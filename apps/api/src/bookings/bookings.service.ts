import { WorkerLock } from '../common/worker-lock';
import { apiKeyLookupPrefix, hashApiKey, isHashedApiKey } from '../common/secret-box';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { BookingSource, BookingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../sessions/sessions.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { UpdateBookingDto } from './dto/update-booking.dto';
import { TransferBookingDto } from './dto/transfer-booking.dto';

const ACTIVE_STATUSES: BookingStatus[] = ['scheduled', 'checked_in'];

/** Normaliza telefone BR para dígitos com DDI 55. */
function normalizePhone(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(BookingsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    // Lock de líder: com várias réplicas, só uma corre o auto-start em cada tick.
    const worker = new WorkerLock(this.prisma, 'bookings-autostart');
    this.timer = setInterval(() => {
      void worker.run(() => this.autoStartDueBookings());
    }, 30_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private select = {
    id: true,
    establishmentId: true,
    courtId: true,
    startsAt: true,
    endsAt: true,
    customerName: true,
    customerPhone: true,
    customerEmail: true,
    notes: true,
    status: true,
    source: true,
    externalId: true,
    courtSessionId: true,
    createdAt: true,
    updatedAt: true,
    court: { select: { id: true, name: true } },
  } as const;

  async list(
    establishmentId: string,
    opts?: { from?: string; to?: string; courtId?: string },
  ) {
    const from = opts?.from ? parseDateParam(opts.from, 'from') : undefined;
    const to = opts?.to ? parseDateParam(opts.to, 'to') : undefined;
    return this.prisma.booking.findMany({
      where: {
        establishmentId,
        courtId: opts?.courtId || undefined,
        ...(from || to
          ? {
              startsAt: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
      },
      orderBy: { startsAt: 'asc' },
      select: this.select,
    });
  }

  async create(
    establishmentId: string,
    dto: CreateBookingDto,
    source: BookingSource = 'internal',
    actor?: AuditActor,
  ) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    this.assertRange(startsAt, endsAt);
    await this.assertCourt(establishmentId, dto.courtId);

    if (dto.externalId) {
      const existing = await this.prisma.booking.findUnique({
        where: {
          establishmentId_externalId: {
            establishmentId,
            externalId: dto.externalId,
          },
        },
      });
      if (existing) throw new ConflictException('externalId já existe');
    }

    const created = await this.withCourtLock(dto.courtId, async (tx) => {
      await this.assertNoOverlap(establishmentId, dto.courtId, startsAt, endsAt, undefined, tx);
      return tx.booking.create({
        data: {
          establishmentId,
          courtId: dto.courtId,
          startsAt,
          endsAt,
          customerName: dto.customerName.trim(),
          customerPhone: normalizePhone(dto.customerPhone),
          customerEmail: dto.customerEmail?.trim().toLowerCase() || null,
          notes: dto.notes?.trim() || null,
          source,
          externalId: dto.externalId?.trim() || null,
        },
        select: this.select,
      });
    });
    this.notifications.scheduleBookingReminder(created.id).catch((e: unknown) =>
      this.log.error(`Lembrete não agendado para ${created.id}: ${e instanceof Error ? e.message : e}`),
    );
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'Booking',
        entityId: created.id,
        summary: `Reserva criada: ${created.customerName}`,
        after: { id: created.id, startsAt: created.startsAt, courtId: created.courtId },
      });
    }
    return created;
  }

  async upsertByExternal(
    establishmentId: string,
    dto: CreateBookingDto & { externalId: string },
  ) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    this.assertRange(startsAt, endsAt);
    await this.assertCourt(establishmentId, dto.courtId);

    const existing = await this.prisma.booking.findUnique({
      where: {
        establishmentId_externalId: {
          establishmentId,
          externalId: dto.externalId,
        },
      },
    });

    if (existing) {
      if (existing.status === 'cancelled') {
        throw new BadRequestException('Reserva externa cancelada; crie novo externalId');
      }
      return this.withCourtLock(dto.courtId, async (tx) => {
        await this.assertNoOverlap(establishmentId, dto.courtId, startsAt, endsAt, existing.id, tx);
        return tx.booking.update({
          where: { id: existing.id },
          data: {
            courtId: dto.courtId,
            startsAt,
            endsAt,
            customerName: dto.customerName.trim(),
            customerPhone: normalizePhone(dto.customerPhone),
            customerEmail: dto.customerEmail?.trim().toLowerCase() || null,
            notes: dto.notes?.trim() || null,
          },
          select: this.select,
        });
      });
    }

    const created = await this.withCourtLock(dto.courtId, async (tx) => {
      await this.assertNoOverlap(establishmentId, dto.courtId, startsAt, endsAt, undefined, tx);
      return tx.booking.create({
        data: {
          establishmentId,
          courtId: dto.courtId,
          startsAt,
          endsAt,
          customerName: dto.customerName.trim(),
          customerPhone: normalizePhone(dto.customerPhone),
          customerEmail: dto.customerEmail?.trim().toLowerCase() || null,
          notes: dto.notes?.trim() || null,
          source: 'api',
          externalId: dto.externalId.trim(),
        },
        select: this.select,
      });
    });
    this.notifications.scheduleBookingReminder(created.id).catch((e: unknown) =>
      this.log.error(`Lembrete não agendado para ${created.id}: ${e instanceof Error ? e.message : e}`),
    );
    return created;
  }

  async update(
    establishmentId: string,
    id: string,
    dto: UpdateBookingDto,
    actor?: AuditActor,
  ) {
    const booking = await this.getOwned(establishmentId, id);
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw new BadRequestException('Reserva encerrada não pode ser editada');
    }

    const courtId = dto.courtId ?? booking.courtId;
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : booking.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : booking.endsAt;
    this.assertRange(startsAt, endsAt);
    if (dto.courtId) await this.assertCourt(establishmentId, courtId);
    const updated = await this.withCourtLock(courtId, async (tx) => {
      await this.assertNoOverlap(establishmentId, courtId, startsAt, endsAt, id, tx);
      return tx.booking.update({
      where: { id },
      data: {
        courtId,
        startsAt,
        endsAt,
        customerName: dto.customerName?.trim(),
        customerPhone:
          dto.customerPhone !== undefined
            ? dto.customerPhone
              ? normalizePhone(dto.customerPhone)
              : null
            : undefined,
        customerEmail:
          dto.customerEmail !== undefined
            ? dto.customerEmail?.trim().toLowerCase() || null
            : undefined,
        notes: dto.notes !== undefined ? dto.notes?.trim() || null : undefined,
        status: dto.status,
      },
      select: this.select,
      });
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Booking',
        entityId: id,
        summary: `Reserva atualizada: ${updated.customerName}`,
        before: {
          courtId: booking.courtId,
          startsAt: booking.startsAt,
          endsAt: booking.endsAt,
          status: booking.status,
        },
        after: {
          courtId: updated.courtId,
          startsAt: updated.startsAt,
          endsAt: updated.endsAt,
          status: updated.status,
        },
      });
    }
    return updated;
  }

  async cancel(establishmentId: string, id: string, actor?: AuditActor) {
    const booking = await this.getOwned(establishmentId, id);
    if (booking.status === 'cancelled') return this.findOne(establishmentId, id);
    await this.releaseSessionWithoutCompleting(establishmentId, booking);
    const updated = await this.prisma.booking.update({
      where: { id },
      data: { status: 'cancelled', courtSessionId: null },
      select: this.select,
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'Booking',
        entityId: id,
        summary: `Reserva cancelada: ${booking.customerName}`,
        before: { status: booking.status },
        after: { status: 'cancelled' },
      });
    }
    return updated;
  }

  async markNoShow(establishmentId: string, id: string, actor?: AuditActor) {
    const booking = await this.getOwned(establishmentId, id);
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw new BadRequestException('Reserva já encerrada');
    }
    await this.releaseSessionWithoutCompleting(establishmentId, booking);
    const updated = await this.prisma.booking.update({
      where: { id },
      data: { status: 'no_show', courtSessionId: null },
      select: this.select,
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Booking',
        entityId: id,
        summary: `Não compareceu: ${booking.customerName}`,
        after: { status: 'no_show' },
      });
    }
    return updated;
  }

  /** Desliga sessão da reserva antes de encerrar, para não marcar completed/feedback. */
  private async releaseSessionWithoutCompleting(
    establishmentId: string,
    booking: { id: string; courtId: string; courtSessionId: string | null },
  ) {
    if (!booking.courtSessionId) return;
    await this.prisma.booking.update({
      where: { id: booking.id },
      data: { courtSessionId: null },
    });
    try {
      await this.sessions.end(establishmentId, booking.courtId);
    } catch (e) {
      // Esperado: a sessão já tinha sido encerrada. Qualquer outra falha fica registada.
      if (!(e instanceof BadRequestException)) {
        this.log.error(`Falha ao encerrar sessão da reserva ${booking.id}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  async pauseSession(establishmentId: string, id: string, actor?: AuditActor) {
    const booking = await this.getOwned(establishmentId, id);
    if (!booking.courtSessionId) {
      throw new BadRequestException('Reserva sem horário em curso');
    }
    const snapshot = await this.sessions.pause(establishmentId, booking.courtId, actor);
    return { booking: await this.findOne(establishmentId, id), snapshot };
  }

  async resumeSession(establishmentId: string, id: string, actor?: AuditActor) {
    const booking = await this.getOwned(establishmentId, id);
    if (!booking.courtSessionId) {
      throw new BadRequestException('Reserva sem horário em curso');
    }
    const snapshot = await this.sessions.resume(establishmentId, booking.courtId, actor);
    return { booking: await this.findOne(establishmentId, id), snapshot };
  }

  async transfer(
    establishmentId: string,
    id: string,
    dto: TransferBookingDto,
    actor?: AuditActor,
  ) {
    const booking = await this.getOwned(establishmentId, id);
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw new BadRequestException('Reserva encerrada não pode ser transferida');
    }
    if (booking.courtSessionId) {
      throw new BadRequestException(
        'Horário já iniciado — encerre a sessão antes de transferir',
      );
    }
    const courtId = dto.courtId || booking.courtId;
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    this.assertRange(startsAt, endsAt);
    await this.assertCourt(establishmentId, courtId);
    const updated = await this.withCourtLock(courtId, async (tx) => {
      await this.assertNoOverlap(establishmentId, courtId, startsAt, endsAt, id, tx);
      return tx.booking.update({
        where: { id },
        data: {
          courtId,
          startsAt,
          endsAt,
          status: 'scheduled',
        },
        select: this.select,
      });
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Booking',
        entityId: id,
        summary: `Reserva transferida: ${booking.customerName}`,
        before: {
          courtId: booking.courtId,
          startsAt: booking.startsAt,
          endsAt: booking.endsAt,
        },
        after: { courtId, startsAt, endsAt },
      });
    }
    return updated;
  }

  async startSession(establishmentId: string, id: string, actor?: AuditActor) {
    const booking = await this.getOwned(establishmentId, id);
    if (
      booking.status === 'cancelled' ||
      booking.status === 'completed' ||
      booking.status === 'no_show'
    ) {
      throw new BadRequestException('Reserva inválida para iniciar horário');
    }
    if (booking.courtSessionId) {
      throw new BadRequestException('Já existe sessão ligada a esta reserva');
    }

    const busy = await this.prisma.courtSession.findFirst({
      where: { courtId: booking.courtId, status: { in: ['active', 'paused'] } },
    });
    if (busy) {
      throw new BadRequestException('Quadra já tem sessão ativa');
    }

    const durationMin = Math.max(
      1,
      Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / 60_000),
    );

    const snapshot = await this.sessions.start(establishmentId, booking.courtId, durationMin);

    const session = await this.prisma.courtSession.findFirst({
      where: { courtId: booking.courtId, status: { in: ['active', 'paused'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!session) throw new BadRequestException('Sessão não criada');

    const updated = await this.prisma.booking.update({
      where: { id },
      data: {
        status: 'checked_in',
        courtSessionId: session.id,
      },
      select: this.select,
    });

    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Booking',
        entityId: id,
        summary: `Horário iniciado: ${booking.customerName}`,
        after: { courtSessionId: session.id },
      });
    }

    return { booking: updated, snapshot };
  }

  private async controlsAreFree(courtId: string) {
    const slots = await this.prisma.controlSlot.findMany({
      where: { courtId },
      select: { displayName: true },
    });
    if (slots.length === 0) return true;
    return slots.every((s) => !s.displayName);
  }

  /** Worker: inicia reserva quando horário livre, controlos livres e janela da reserva. */
  async autoStartDueBookings() {
    const now = new Date();
    const due = await this.prisma.booking.findMany({
      where: {
        status: { in: ACTIVE_STATUSES },
        courtSessionId: null,
        startsAt: { lte: now },
        endsAt: { gt: now },
        establishment: { autoStartSessions: true },
      },
      take: 20,
      orderBy: { startsAt: 'asc' },
    });

    for (const b of due) {
      try {
        const busy = await this.prisma.courtSession.findFirst({
          where: { courtId: b.courtId, status: { in: ['active', 'paused'] } },
        });
        if (busy) continue;
        if (!(await this.controlsAreFree(b.courtId))) continue;
        await this.startSession(b.establishmentId, b.id);
        this.log.log(`Auto-start booking ${b.id} court ${b.courtId}`);
      } catch (e) {
        this.log.warn(
          `Auto-start skip ${b.id}: ${e instanceof Error ? e.message : e}`,
        );
      }
    }

    const idleCourts = await this.prisma.court.findMany({
      where: {
        status: 'idle',
        archivedAt: null,
        establishment: { autoStartSessions: true },
      },
      select: {
        id: true,
        establishmentId: true,
        establishment: { select: { preGameLeadMin: true } },
      },
    });

    for (const court of idleCourts) {
      try {
        const busy = await this.prisma.courtSession.findFirst({
          where: { courtId: court.id, status: { in: ['active', 'paused'] } },
        });
        if (busy) continue;
        if (!(await this.controlsAreFree(court.id))) continue;

        const leadMin = court.establishment.preGameLeadMin ?? 15;
        const horizon = new Date(now.getTime() + leadMin * 60_000);
        const next = await this.prisma.booking.findFirst({
          where: {
            courtId: court.id,
            status: { in: ACTIVE_STATUSES },
            courtSessionId: null,
            endsAt: { gt: now },
            startsAt: { lte: horizon },
          },
          orderBy: { startsAt: 'asc' },
        });
        if (!next) continue;
        await this.startSession(next.establishmentId, next.id);
        this.log.log(`Auto-start next booking ${next.id} court ${court.id}`);
      } catch (e) {
        this.log.warn(
          `Auto-start court ${court.id}: ${e instanceof Error ? e.message : e}`,
        );
      }
    }
  }

  /** Procura pelo hash (`h1:<sha256>:…`); chaves legadas em texto puro são migradas no primeiro uso. */
  async findEstablishmentByApiKey(apiKey: string) {
    const hashed = await this.prisma.establishment.findFirst({
      where: { apiKey: { startsWith: apiKeyLookupPrefix(apiKey) } },
      select: { id: true, name: true, slug: true },
    });
    if (hashed) return hashed;
    // Um valor já em hash (`h1:…`, visto num dump) nunca serve de credencial.
    if (isHashedApiKey(apiKey)) return null;
    const legacy = await this.prisma.establishment.findFirst({
      where: { apiKey, NOT: { apiKey: { startsWith: 'h1:' } } },
      select: { id: true, name: true, slug: true },
    });
    if (legacy) {
      await this.prisma.establishment.update({
        where: { id: legacy.id },
        data: { apiKey: hashApiKey(apiKey) },
      });
    }
    return legacy;
  }

  private async findOne(establishmentId: string, id: string) {
    return this.prisma.booking.findFirst({
      where: { id, establishmentId },
      select: this.select,
    });
  }

  private async getOwned(establishmentId: string, id: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id, establishmentId },
    });
    if (!booking) throw new NotFoundException('Reserva não encontrada');
    return booking;
  }

  private assertRange(startsAt: Date, endsAt: Date) {
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      throw new BadRequestException('Datas inválidas');
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException('endsAt deve ser depois de startsAt');
    }
  }

  private async assertCourt(establishmentId: string, courtId: string) {
    const court = await this.prisma.court.findFirst({ where: { id: courtId, establishmentId, archivedAt: null } });
    if (!court) throw new NotFoundException('Quadra não encontrada');
  }

  /**
   * Serializa escritas de reservas da mesma quadra (advisory lock da transação):
   * o check de sobreposição e o insert/update deixam de poder intercalar.
   * A constraint `booking_no_overlap` no banco é a segunda barreira (23P01 → 409).
   */
  private async withCourtLock<T>(courtId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`booking:${courtId}`}))`;
        return fn(tx);
      });
    } catch (e) {
      if (isExclusionViolation(e)) {
        throw new ConflictException('Conflito com outra reserva neste horário');
      }
      throw e;
    }
  }

  private async assertNoOverlap(
    establishmentId: string,
    courtId: string,
    startsAt: Date,
    endsAt: Date,
    excludeId?: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const clash = await db.booking.findFirst({
      where: {
        establishmentId,
        courtId,
        status: { in: ACTIVE_STATUSES },
        id: excludeId ? { not: excludeId } : undefined,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { id: true, customerName: true, startsAt: true, endsAt: true },
    });
    if (clash) {
      throw new ConflictException(
        `Conflito com reserva de ${clash.customerName} (${clash.startsAt.toISOString()} – ${clash.endsAt.toISOString()})`,
      );
    }
  }
}

/** 23P01 = exclusion_violation (constraint booking_no_overlap). */
function isExclusionViolation(e: unknown): boolean {
  const text = e instanceof Error ? e.message : String(e);
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    const meta = e.meta as { code?: string } | undefined;
    if (meta?.code === '23P01') return true;
  }
  return text.includes('23P01') || text.includes('booking_no_overlap');
}

/** Datas de filtro vindas da query: inválidas → 400 em vez de erro do Prisma (500). */
function parseDateParam(value: string, name: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Parâmetro ${name} não é uma data válida`);
  return d;
}
