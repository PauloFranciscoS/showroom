import { WorkerLock } from '../common/worker-lock';
import { Prisma } from '@prisma/client';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  forwardRef,
  Logger,
} from '@nestjs/common';
import { WsEvents } from '@arenasport/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CourtStateService } from '../court-state/court-state.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ControlsService } from '../controls/controls.service';
import { MatchesService } from '../matches/matches.service';
import { FeedbackService } from '../feedback/feedback.service';
import { AuditService, type AuditActor } from '../audit/audit.service';

@Injectable()
export class SessionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly courtState: CourtStateService,
    private readonly audit: AuditService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
    @Inject(forwardRef(() => ControlsService))
    private readonly controls: ControlsService,
    @Inject(forwardRef(() => MatchesService))
    private readonly matches: MatchesService,
    @Inject(forwardRef(() => FeedbackService))
    private readonly feedback: FeedbackService,
  ) {}

  onModuleInit() {
    const worker = new WorkerLock(this.prisma, 'sessions-expire');
    this.timer = setInterval(() => {
      void worker.run(() => this.expireDueSessions());
    }, 12_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async start(
    establishmentId: string,
    courtId: string,
    durationMin: number,
    opts?: {
      gameTypeId?: string;
      sideALabel?: string;
      sideBLabel?: string;
      actor?: AuditActor;
    },
  ) {
    // Quadra arquivada não inicia horários novos.
    const court = await this.prisma.court.findFirst({ where: { id: courtId, establishmentId, archivedAt: null } });
    if (!court) throw new NotFoundException('Quadra não encontrada');

    const startedAt = new Date();
    const endsAt = new Date(startedAt.getTime() + durationMin * 60_000);

    // Lock por quadra + índice único parcial (court_session_one_active): início manual,
    // auto-start e outra réplica da API não criam duas sessões ativas.
    let session;
    try {
      session = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`session:${courtId}`}))`;
        const active = await tx.courtSession.findFirst({
          where: { courtId, status: { in: ['active', 'paused'] } },
          select: { id: true },
        });
        if (active) throw new BadRequestException('Já existe sessão ativa nesta quadra');
        return tx.courtSession.create({
          data: { courtId, status: 'active', startedAt, endsAt, durationMin },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException('Já existe sessão ativa nesta quadra');
      }
      throw e;
    }

    await this.prisma.court.update({
      where: { id: courtId },
      data: { status: 'active' },
    });

    // novos QRs para este horário
    await this.controls.rotateTokens(courtId, session.id);

    await this.matches.startMatch(establishmentId, courtId, {
      gameTypeId: opts?.gameTypeId,
      sideALabel: opts?.sideALabel,
      sideBLabel: opts?.sideBLabel,
      sessionId: session.id,
    });

    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.SESSION_CHANGED, snapshot.session);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    if (opts?.actor) {
      await this.audit.log({
        actor: opts.actor,
        action: 'create',
        entityType: 'CourtSession',
        entityId: session.id,
        summary: `Sessão iniciada (${durationMin} min)`,
        after: { courtId, durationMin },
      });
    }
    return snapshot;
  }

  async pause(establishmentId: string, courtId: string, actor?: AuditActor) {
    await this.assertCourt(establishmentId, courtId);
    const session = await this.getActive(courtId);
    if (!session.endsAt) throw new BadRequestException('Sessão sem endsAt');
    const remaining = Math.max(0, session.endsAt.getTime() - Date.now());
    await this.prisma.courtSession.update({
      where: { id: session.id },
      data: {
        status: 'paused',
        pausedAt: new Date(),
        pausedRemainingMs: remaining,
        endsAt: null,
      },
    });
    await this.prisma.court.update({ where: { id: courtId }, data: { status: 'paused' } });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'CourtSession',
        entityId: session.id,
        summary: 'Sessão pausada',
      });
    }
    return this.broadcast(courtId);
  }

  async resume(establishmentId: string, courtId: string, actor?: AuditActor) {
    await this.assertCourt(establishmentId, courtId);
    const session = await this.prisma.courtSession.findFirst({
      where: { courtId, status: 'paused' },
      orderBy: { createdAt: 'desc' },
    });
    if (!session) throw new BadRequestException('Nenhuma sessão pausada');
    const remaining = session.pausedRemainingMs ?? 0;
    await this.prisma.courtSession.update({
      where: { id: session.id },
      data: {
        status: 'active',
        pausedAt: null,
        pausedRemainingMs: null,
        endsAt: new Date(Date.now() + remaining),
      },
    });
    await this.prisma.court.update({ where: { id: courtId }, data: { status: 'active' } });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'CourtSession',
        entityId: session.id,
        summary: 'Sessão retomada',
      });
    }
    return this.broadcast(courtId);
  }

  async end(establishmentId: string, courtId: string, actor?: AuditActor) {
    await this.assertCourt(establishmentId, courtId);
    const result = await this.endInternal(courtId);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'CourtSession',
        entityId: courtId,
        summary: 'Sessão encerrada',
      });
    }
    return result;
  }

  private async endInternal(courtId: string) {
    const session = await this.prisma.courtSession.findFirst({
      where: { courtId, status: { in: ['active', 'paused'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!session) throw new BadRequestException('Nenhuma sessão ativa');

    await this.prisma.courtSession.update({
      where: { id: session.id },
      data: { status: 'ended', endsAt: new Date(), pausedAt: null },
    });

    await this.prisma.match.updateMany({
      where: { courtId, status: { in: ['pending', 'active'] } },
      data: { status: 'finished' },
    });

    await this.prisma.court.update({
      where: { id: courtId },
      data: { status: 'idle' },
    });

    // QRs novos para o próximo horário (disponíveis na TV)
    await this.controls.rotateTokens(courtId);

    const booking = await this.prisma.booking.findFirst({
      where: { courtSessionId: session.id },
    });
    if (booking) {
      await this.prisma.booking.update({
        where: { id: booking.id },
        data: { status: 'completed' },
      });
      this.feedback.createForBooking(booking.id).catch((e: unknown) =>
        this.logger.error(`Avaliação não criada para ${booking.id}: ${e instanceof Error ? e.message : e}`),
      );
    }

    return this.broadcast(courtId);
  }

  private async expireDueSessions() {
    const active = await this.prisma.courtSession.findMany({
      where: { status: 'active', endsAt: { not: null } },
      include: { court: { select: { establishment: { select: { sessionGraceMin: true } } } } },
    });
    const now = Date.now();
    for (const s of active) {
      if (!s.endsAt) continue;
      const graceMin = s.court.establishment.sessionGraceMin ?? 5;
      const deadline = s.endsAt.getTime() + Math.max(0, graceMin) * 60_000;
      if (deadline > now) continue;
      try {
        await this.endInternal(s.courtId);
      } catch (e) {
        // Corrida com encerramento manual é normal; falha real precisa de aparecer no log.
        this.logger.warn(`Expirar sessão ${s.id} (quadra ${s.courtId}) falhou: ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  private async getActive(courtId: string) {
    const session = await this.prisma.courtSession.findFirst({
      where: { courtId, status: 'active' },
      orderBy: { createdAt: 'desc' },
    });
    if (!session) throw new BadRequestException('Nenhuma sessão ativa');
    return session;
  }

  private async assertCourt(establishmentId: string, courtId: string) {
    const court = await this.prisma.court.findFirst({ where: { id: courtId, establishmentId } });
    if (!court) throw new NotFoundException('Quadra não encontrada');
  }

  private async broadcast(courtId: string) {
    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.SESSION_CHANGED, snapshot.session);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    return snapshot;
  }
}
