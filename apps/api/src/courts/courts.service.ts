import { Prisma } from '@prisma/client';
import { BadRequestException, Inject, Injectable, NotFoundException, forwardRef } from '@nestjs/common';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { DEFAULT_LAYOUT } from '@arenasport/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { CreateCourtDto } from './dto/create-court.dto';
import { UpdateCourtDto } from './dto/update-court.dto';
import { generateToken } from '../common/crypto.util';

@Injectable()
export class CourtsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  list(establishmentId: string) {
    return this.prisma.court.findMany({
      where: { establishmentId, archivedAt: null },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        status: true,
        defaultGameTypeId: true,
        establishmentId: true,
        createdAt: true,
        updatedAt: true,
        tvDevice: {
          select: {
            id: true,
            connectionStatus: true,
            lastSeenAt: true,
            pairingCode: true,
          },
        },
        defaultGameType: { select: { id: true, name: true, slug: true } },
        sessions: {
          where: { status: { in: ['active', 'paused'] } },
          take: 1,
          select: {
            id: true,
            status: true,
            endsAt: true,
            durationMin: true,
            startedAt: true,
          },
        },
      },
    });
  }

  async get(establishmentId: string, id: string) {
    // Arquivada = 404 (o histórico continua nas reservas/partidas).
    const court = await this.prisma.court.findFirst({
      where: { id, establishmentId, archivedAt: null },
      include: {
        tvDevice: true,
        defaultGameType: true,
        layout: true,
        tickerItems: { orderBy: { order: 'asc' } },
        mediaAsset: true,
        playlist: { select: { id: true, name: true } },
        controlSlots: {
          include: {
            tokens: { where: { active: true }, orderBy: { createdAt: 'desc' }, take: 1 },
          },
        },
        sessions: { orderBy: { createdAt: 'desc' }, take: 5 },
        matches: {
          where: { status: { in: ['pending', 'active'] } },
          take: 1,
          include: { gameType: true },
        },
      },
    });
    if (!court) throw new NotFoundException('Quadra não encontrada');
    return court;
  }

  /** Alertas TV + convidado em destaque para a topbar do admin. */
  async pulse(establishmentId: string) {
    const courts = await this.list(establishmentId);
    const alerts: Array<{
      id: string;
      title: string;
      detail: string;
      tone: 'warn' | 'danger';
    }> = [];

    for (const c of courts) {
      if (!c.tvDevice) {
        alerts.push({
          id: `${c.id}-notv`,
          title: c.name,
          detail: 'Ainda sem TV ligada',
          tone: 'warn',
        });
      } else if (c.tvDevice.connectionStatus !== 'online') {
        const seen = c.tvDevice.lastSeenAt
          ? new Date(c.tvDevice.lastSeenAt).toLocaleString('pt-BR')
          : '—';
        alerts.push({
          id: `${c.id}-off`,
          title: c.name,
          detail: `TV offline (último sinal ${seen})`,
          tone: 'danger',
        });
      }
    }

    const now = new Date();
    const playing = await this.prisma.booking.findFirst({
      where: {
        establishmentId,
        status: 'checked_in',
        courtSession: { status: { in: ['active', 'paused'] } },
      },
      orderBy: { startsAt: 'asc' },
      select: {
        customerName: true,
        startsAt: true,
        court: { select: { name: true } },
      },
    });

    const firstToken = (name: string) => name.trim().split(/\s+/)[0] || name;

    if (playing?.customerName) {
      return {
        alerts: alerts.slice(0, 12),
        alertCount: alerts.length,
        guest: {
          firstName: firstToken(playing.customerName),
          courtName: playing.court.name,
          kind: 'now' as const,
          startsAt: playing.startsAt.toISOString(),
        },
      };
    }

    const next = await this.prisma.booking.findFirst({
      where: {
        establishmentId,
        status: { in: ['scheduled', 'checked_in'] },
        courtSessionId: null,
        endsAt: { gt: now },
      },
      orderBy: { startsAt: 'asc' },
      select: {
        customerName: true,
        startsAt: true,
        court: { select: { name: true } },
      },
    });

    return {
      alerts: alerts.slice(0, 12),
      alertCount: alerts.length,
      guest: next?.customerName
        ? {
            firstName: firstToken(next.customerName),
            courtName: next.court.name,
            kind: 'next' as const,
            startsAt: next.startsAt.toISOString(),
          }
        : null,
    };
  }

  /** Payload leve para polling da operação (sem layout/mídia/tokens). */
  async getLive(establishmentId: string, id: string) {
    const court = await this.prisma.court.findFirst({
      where: { id, establishmentId, archivedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        defaultGameTypeId: true,
        tvDevice: {
          select: {
            connectionStatus: true,
            pairingCode: true,
            lastSeenAt: true,
          },
        },
        sessions: {
          where: { status: { in: ['active', 'paused'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            endsAt: true,
            durationMin: true,
            startedAt: true,
          },
        },
        matches: {
          where: { status: { in: ['pending', 'active'] } },
          take: 1,
          select: {
            id: true,
            status: true,
            sideALabel: true,
            sideBLabel: true,
            score: true,
            gameType: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!court) throw new NotFoundException('Quadra não encontrada');
    return court;
  }

  async create(establishmentId: string, dto: CreateCourtDto, actor?: AuditActor) {
    const court = await this.prisma.court.create({
      data: {
        name: dto.name,
        establishmentId,
        defaultGameTypeId: dto.defaultGameTypeId,
        layout: { create: { config: DEFAULT_LAYOUT as object } },
        controlSlots: {
          create: [{ side: 'A' }, { side: 'B' }],
        },
      },
      include: { controlSlots: true, layout: true },
    });

    for (const slot of court.controlSlots) {
      await this.prisma.controlToken.create({
        data: { slotId: slot.id, token: generateToken(16), active: true },
      });
    }

    const full = await this.get(establishmentId, court.id);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'Court',
        entityId: court.id,
        summary: `Quadra criada: ${court.name}`,
        after: { id: court.id, name: court.name },
      });
    }
    return full;
  }

  async update(
    establishmentId: string,
    id: string,
    dto: UpdateCourtDto,
    actor?: AuditActor,
  ) {
    const before = await this.get(establishmentId, id);
    await this.prisma.court.update({
      where: { id },
      data: {
        name: dto.name,
        defaultGameTypeId: dto.defaultGameTypeId === undefined ? undefined : dto.defaultGameTypeId,
        status: dto.status,
        mediaAssetId: dto.mediaAssetId === undefined ? undefined : dto.mediaAssetId,
      },
    });
    const after = await this.get(establishmentId, id);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Court',
        entityId: id,
        summary: `Quadra atualizada: ${after.name}`,
        before: { id: before.id, name: before.name, status: before.status },
        after: { id: after.id, name: after.name, status: after.status },
      });
    }
    return after;
  }

  /**
   * Remove a quadra. Com histórico (reservas, sessões ou partidas) é **arquivada** —
   * sai das listas e da TV, mas a agenda e os relatórios antigos continuam íntegros.
   * Sem histórico é apagada de vez. Com horário em curso, recusa.
   */
  async remove(establishmentId: string, id: string, actor?: AuditActor) {
    const before = await this.get(establishmentId, id);
    const active = await this.prisma.courtSession.count({
      where: { courtId: id, status: { in: ['active', 'paused'] } },
    });
    if (active > 0) throw new BadRequestException('Encerre o horário em curso antes de remover a quadra');
    const futureBookings = await this.prisma.booking.count({
      where: { courtId: id, status: { in: ['scheduled', 'checked_in'] }, endsAt: { gt: new Date() } },
    });
    if (futureBookings > 0) {
      throw new BadRequestException(`A quadra tem ${futureBookings} reserva(s) futura(s): transfira ou cancele antes`);
    }

    const [bookings, sessions, matches] = await Promise.all([
      this.prisma.booking.count({ where: { courtId: id } }),
      this.prisma.courtSession.count({ where: { courtId: id } }),
      this.prisma.match.count({ where: { courtId: id } }),
    ]);
    let archived = bookings + sessions + matches > 0;

    const tv = await this.prisma.tvDevice.findUnique({ where: { courtId: id } });
    if (tv?.deviceToken) await this.realtime.revokeDeviceToken(tv.deviceToken);

    if (archived) {
      await this.prisma.$transaction([
        this.prisma.tvDevice.deleteMany({ where: { courtId: id } }),
        this.prisma.controlToken.updateMany({
          where: { slot: { courtId: id }, active: true },
          data: { active: false, revokedAt: new Date() },
        }),
        this.prisma.court.update({ where: { id }, data: { archivedAt: new Date(), status: 'idle' } }),
      ]);
    } else {
      try {
        await this.prisma.court.delete({ where: { id } });
      } catch (e) {
        // Uma reserva/sessão entrou entretanto (FK NO ACTION): arquiva em vez de falhar.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003')) throw e;
        archived = true;
        await this.prisma.court.update({ where: { id }, data: { archivedAt: new Date(), status: 'idle' } });
      }
    }
    if (actor) {
      await this.audit.log({
        actor,
        action: archived ? 'archive' : 'delete',
        entityType: 'Court',
        entityId: id,
        summary: `${archived ? 'Quadra arquivada' : 'Quadra removida'}: ${before.name}`,
        before: { id: before.id, name: before.name },
      });
    }
    return { ok: true, archived };
  }
}
