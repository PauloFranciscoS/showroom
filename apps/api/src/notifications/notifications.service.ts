import { randomUUID } from 'crypto';
import { WorkerLock } from '../common/worker-lock';
import { openConfig } from '../common/secret-box';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { adjustToBusinessHours, DEFAULT_BUSINESS_HOURS, type BusinessHoursMap } from './business-hours';
import { sendEmail, type SmtpConfig } from './adapters/email.adapter';
import { sendWhatsApp } from './adapters/whatsapp.adapter';
import { asJson } from '../common/json.util';
import type { WhatsappConfig } from '../whatsapp/whatsapp.service';

const MIN_BEFORE_MS = 60 * 60 * 1000;
const OUTBOX_TICK_MS = 20_000;
const OUTBOX_BATCH = 20;
const OUTBOX_MAX_ATTEMPTS = 5;
const OUTBOX_RETRY_MS = 5 * 60_000;
/** Bem acima do pior lote (20 envios × timeout do provedor). */
const OUTBOX_STUCK_MS = 30 * 60_000;

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(NotificationsService.name);
  private timer: NodeJS.Timeout | null = null;
  private readonly worker: WorkerLock;

  constructor(private readonly prisma: PrismaService) {
    this.worker = new WorkerLock(prisma, 'notifications-outbox');
  }

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.worker.run(async () => {
        await this.dispatchDue();
      });
    }, OUTBOX_TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async scheduleBookingReminder(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        court: true,
        establishment: true,
      },
    });
    if (!booking) return;
    if (!booking.customerPhone && !booking.customerEmail) return;

    const hours = (booking.establishment.businessHours as BusinessHoursMap | null) || null;
    const tz = booking.establishment.timezone || 'America/Sao_Paulo';
    const desired = new Date(booking.startsAt.getTime() - 24 * 60 * 60 * 1000);
    const deadline = new Date(booking.startsAt.getTime() - MIN_BEFORE_MS);
    const scheduledFor = adjustToBusinessHours(desired, hours, tz, deadline);

    const payload = {
      customerName: booking.customerName,
      courtName: booking.court.name,
      startsAt: booking.startsAt.toISOString(),
      establishmentName: booking.establishment.name,
    };

    if (booking.customerPhone) {
      if (!scheduledFor) {
        await this.upsertCancelled(
          booking.establishmentId,
          booking.id,
          'whatsapp',
          'booking.reminder_24h',
          booking.customerPhone,
          payload,
          'Fora da janela útil / horário comercial',
        );
      } else {
        await this.enqueue({
          establishmentId: booking.establishmentId,
          bookingId: booking.id,
          channel: 'whatsapp',
          templateKey: 'booking.reminder_24h',
          to: booking.customerPhone,
          payload,
          scheduledFor,
        });
      }
    }

    if (booking.customerEmail) {
      const emailAt = scheduledFor || adjustToBusinessHours(desired, hours, tz, deadline);
      if (!emailAt) {
        await this.upsertCancelled(
          booking.establishmentId,
          booking.id,
          'email',
          'booking.reminder_24h',
          booking.customerEmail,
          payload,
          'Fora da janela útil / horário comercial',
        );
      } else {
        await this.enqueue({
          establishmentId: booking.establishmentId,
          bookingId: booking.id,
          channel: 'email',
          templateKey: 'booking.reminder_24h',
          to: booking.customerEmail,
          payload,
          scheduledFor: emailAt,
        });
      }
    }
  }

  async scheduleFeedbackRequest(opts: {
    establishmentId: string;
    bookingId: string;
    token: string;
    customerPhone?: string | null;
    customerEmail?: string | null;
    customerName: string;
    establishmentName: string;
  }) {
    const base =
      process.env.FEEDBACK_BASE_URL ||
      process.env.ADMIN_PUBLIC_URL ||
      'http://localhost:3000';
    const link = `${base.replace(/\/$/, '')}/feedback/${opts.token}`;
    const payload = {
      customerName: opts.customerName,
      establishmentName: opts.establishmentName,
      link,
    };
    const scheduledFor = new Date();

    if (opts.customerPhone) {
      await this.enqueue({
        establishmentId: opts.establishmentId,
        bookingId: opts.bookingId,
        channel: 'whatsapp',
        templateKey: 'feedback.request',
        to: opts.customerPhone,
        payload,
        scheduledFor,
      });
    }
    if (opts.customerEmail) {
      await this.enqueue({
        establishmentId: opts.establishmentId,
        bookingId: opts.bookingId,
        channel: 'email',
        templateKey: 'feedback.request',
        to: opts.customerEmail,
        payload,
        scheduledFor,
      });
    }
  }

  async enqueue(input: {
    establishmentId: string;
    bookingId?: string;
    channel: 'email' | 'whatsapp';
    templateKey: string;
    to: string;
    payload: Prisma.InputJsonValue;
    scheduledFor: Date;
  }) {
    const idempotencyKey = `${input.templateKey}:${input.bookingId || 'none'}:${input.channel}:${input.to}`;
    await this.prisma.notificationOutbox.upsert({
      where: { idempotencyKey },
      create: {
        establishmentId: input.establishmentId,
        bookingId: input.bookingId,
        channel: input.channel,
        templateKey: input.templateKey,
        to: input.to,
        payload: input.payload,
        scheduledFor: input.scheduledFor,
        status: 'pending',
        idempotencyKey,
      },
      update: {
        scheduledFor: input.scheduledFor,
        payload: input.payload,
        status: 'pending',
        lastError: null,
        attempts: 0,
      },
    });
  }

  private async upsertCancelled(
    establishmentId: string,
    bookingId: string,
    channel: 'email' | 'whatsapp',
    templateKey: string,
    to: string,
    payload: Prisma.InputJsonValue,
    reason: string,
  ) {
    const idempotencyKey = `${templateKey}:${bookingId}:${channel}:${to}`;
    await this.prisma.notificationOutbox.upsert({
      where: { idempotencyKey },
      create: {
        establishmentId,
        bookingId,
        channel,
        templateKey,
        to,
        payload,
        scheduledFor: new Date(),
        status: 'cancelled',
        lastError: reason,
        idempotencyKey,
      },
      update: {
        status: 'cancelled',
        lastError: reason,
      },
    });
  }

  /**
   * Reclama até OUTBOX_BATCH linhas de forma atómica (FOR UPDATE SKIP LOCKED → `processing`):
   * duas instâncias nunca enviam a mesma mensagem. Linhas presas em `processing`
   * (processo morreu a meio) voltam a `pending` após OUTBOX_STUCK_MS.
   */
  async dispatchDue() {
    // Colunas `timestamp` sem fuso guardam UTC: comparar sempre com NOW() em UTC.
    await this.prisma.$executeRaw`
      UPDATE "NotificationOutbox"
      SET status = 'pending', "lockedAt" = NULL, "claimId" = NULL, "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      WHERE status = 'processing'
        AND "lockedAt" < (NOW() AT TIME ZONE 'UTC') - (${OUTBOX_STUCK_MS} * INTERVAL '1 millisecond')`;

    const claimId = randomUUID();
    const claimed = await this.prisma.$queryRaw<Array<{ id: string }>>`
      WITH due AS MATERIALIZED (
        SELECT id FROM "NotificationOutbox"
        WHERE status = 'pending' AND "scheduledFor" <= (NOW() AT TIME ZONE 'UTC')
        ORDER BY "scheduledFor"
        FOR UPDATE SKIP LOCKED
        LIMIT ${OUTBOX_BATCH}
      )
      UPDATE "NotificationOutbox" o
      SET status = 'processing', "lockedAt" = (NOW() AT TIME ZONE 'UTC'),
          "claimId" = ${claimId}, "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      FROM due WHERE o.id = due.id
      RETURNING o.id`;
    for (const row of claimed) {
      try {
        await this.sendOne(row.id, claimId);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        this.log.error(`Notify crash ${row.id}: ${message}`);
        await this.markFailure(row.id, claimId, message);
      }
    }
    return claimed.length;
  }

  /** Fecha a linha só se ainda for desta reivindicação (cancelada/reclamada por outro → não mexe). */
  private async markFailure(id: string, claimId: string, error: string) {
    const row = await this.prisma.notificationOutbox.findUnique({ where: { id }, select: { attempts: true } });
    await this.prisma.notificationOutbox.updateMany({
      where: { id, claimId, status: 'processing' },
      data: {
        status: (row?.attempts ?? 0) >= OUTBOX_MAX_ATTEMPTS - 1 ? 'failed' : 'pending',
        lastError: error.slice(0, 1000),
        lockedAt: null,
        claimId: null,
        attempts: { increment: 1 },
        scheduledFor: new Date(Date.now() + OUTBOX_RETRY_MS),
      },
    });
  }

  private async sendOne(id: string, claimId: string) {
    const row = await this.prisma.notificationOutbox.findUnique({ where: { id } });
    // Cancelada entretanto (ex.: reserva cancelada) ou reclamada por outro worker: não envia.
    if (!row || row.status !== 'processing' || row.claimId !== claimId) return;

    const payload = row.payload as Record<string, string>;
    let result: { ok: true } | { ok: false; error: string };

    if (row.channel === 'email') {
      const subject =
        row.templateKey === 'feedback.request'
          ? `Avalie sua experiência — ${payload.establishmentName || 'ArenaSport'}`
          : `Lembrete de reserva — ${payload.establishmentName || 'ArenaSport'}`;
      const text =
        row.templateKey === 'feedback.request'
          ? `Olá ${payload.customerName}, conte-nos como foi. Avalie aqui: ${payload.link}`
          : `Olá ${payload.customerName}, lembrete: ${payload.courtName} em ${new Date(payload.startsAt).toLocaleString('pt-BR')} (${payload.establishmentName}).`;
      const est = await this.prisma.establishment.findUnique({
        where: { id: row.establishmentId },
        select: { emailConfig: true },
      });
      const smtp = est?.emailConfig ? openConfig('emailConfig', asJson<SmtpConfig>(est.emailConfig)) : null;
      result = await sendEmail({ to: row.to, subject, text }, smtp);
    } else {
      const estWa = await this.prisma.establishment.findUnique({
        where: { id: row.establishmentId },
        select: { whatsappConfig: true },
      });
      const waCfg = estWa?.whatsappConfig
        ? openConfig('whatsappConfig', asJson<WhatsappConfig>(estWa.whatsappConfig))
        : null;

      if (
        row.templateKey === 'feedback.request' &&
        waCfg &&
        waCfg.feedbackEnabled === false
      ) {
        await this.prisma.notificationOutbox.update({
          where: { id },
          data: { status: 'cancelled', lastError: 'WhatsApp avaliação desligada' },
        });
        return;
      }
      if (
        row.templateKey === 'booking.reminder_24h' &&
        waCfg &&
        waCfg.reminderEnabled === false
      ) {
        await this.prisma.notificationOutbox.update({
          where: { id },
          data: { status: 'cancelled', lastError: 'WhatsApp lembrete desligado' },
        });
        return;
      }

      const defaultFeedback = `Olá ${payload.customerName}! Avalie sua experiência: ${payload.link}`;
      const defaultReminder = `Olá ${payload.customerName}! Lembrete: ${payload.courtName} em ${new Date(payload.startsAt).toLocaleString('pt-BR')} — ${payload.establishmentName}.`;
      const body =
        row.templateKey === 'feedback.request'
          ? (waCfg?.feedbackText || defaultFeedback)
              .replace(/\{nome\}/gi, payload.customerName || '')
              .replace(/\{link\}/gi, payload.link || '')
              .replace(/\{estabelecimento\}/gi, payload.establishmentName || '')
          : (waCfg?.reminderText || defaultReminder)
              .replace(/\{nome\}/gi, payload.customerName || '')
              .replace(/\{quadra\}/gi, payload.courtName || '')
              .replace(/\{horario\}/gi, payload.startsAt ? new Date(payload.startsAt).toLocaleString('pt-BR') : '')
              .replace(/\{estabelecimento\}/gi, payload.establishmentName || '');

      result = await sendWhatsApp({
        to: row.to,
        body,
        templateKey: row.templateKey,
        templateParams: [
          payload.customerName || '',
          payload.courtName || payload.establishmentName || '',
          payload.startsAt
            ? new Date(payload.startsAt).toLocaleString('pt-BR')
            : payload.link || '',
        ],
        whatsappConfig: waCfg,
      });
    }

    if (result.ok) {
      await this.prisma.notificationOutbox.updateMany({
        where: { id, claimId, status: 'processing' },
        data: { status: 'sent', sentAt: new Date(), lockedAt: null, claimId: null, attempts: { increment: 1 } },
      });
    } else {
      this.log.warn(`Notify fail ${id}: ${result.error}`);
      await this.markFailure(id, claimId, result.error);
    }
  }

  defaultHours() {
    return DEFAULT_BUSINESS_HOURS;
  }
}
