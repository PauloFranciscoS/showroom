import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WorkerLock } from '../common/worker-lock';

const DAY_MS = 86_400_000;
const TICK_MS = 6 * 60 * 60_000;
const FIRST_RUN_MS = 5 * 60_000;
const BATCH = 5000;
const MAX_BATCHES = 200;

function days(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export type RetentionPolicy = {
  auditDays: number;
  outboxDays: number;
  scoreEventDays: number;
  controlTokenDays: number;
};

export function retentionPolicy(): RetentionPolicy {
  return {
    auditDays: days('RETENTION_AUDIT_DAYS', 365),
    outboxDays: days('RETENTION_OUTBOX_DAYS', 90),
    scoreEventDays: days('RETENTION_SCORE_EVENTS_DAYS', 180),
    controlTokenDays: days('RETENTION_CONTROL_TOKEN_DAYS', 30),
  };
}

/**
 * Limpeza periódica (a cada 6 h, um executor entre réplicas) das tabelas que só crescem.
 * Nunca toca em reservas, partidas, sessões, avaliações nem cadastros.
 */
@Injectable()
export class RetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RetentionService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private firstRun: NodeJS.Timeout | null = null;

  onModuleInit() {
    const worker = new WorkerLock(this.prisma, 'retention', 30 * 60_000);
    const tick = () =>
      void worker.run(async () => {
        await this.purge();
      });
    // Primeira passagem 5 min após o arranque (deploys frequentes não a adiam indefinidamente).
    this.firstRun = setTimeout(tick, FIRST_RUN_MS);
    this.timer = setInterval(tick, TICK_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.firstRun) clearTimeout(this.firstRun);
  }

  /** Apaga em lotes (locks curtos, sem um DELETE gigante na primeira execução). */
  private async deleteInBatches(table: 'AuditLog' | 'ScoreEvent', cutoff: Date): Promise<number> {
    let total = 0;
    for (let i = 0; i < MAX_BATCHES; i++) {
      const n =
        table === 'AuditLog'
          ? await this.prisma.$executeRaw`
              DELETE FROM "AuditLog" WHERE id IN (
                SELECT id FROM "AuditLog" WHERE "createdAt" < ${cutoff} LIMIT ${BATCH})`
          : await this.prisma.$executeRaw`
              DELETE FROM "ScoreEvent" WHERE id IN (
                SELECT se.id FROM "ScoreEvent" se JOIN "Match" m ON m.id = se."matchId"
                WHERE se."createdAt" < ${cutoff} AND m.status = 'finished' LIMIT ${BATCH})`;
      total += n;
      if (n < BATCH) break;
    }
    return total;
  }

  async purge(policy: RetentionPolicy = retentionPolicy(), now = new Date()) {
    const before = (d: number) => new Date(now.getTime() - d * DAY_MS);
    const result = {
      outbox: (
        await this.prisma.notificationOutbox.deleteMany({
          where: {
            OR: [
              { status: { in: ['sent', 'cancelled'] }, updatedAt: { lt: before(policy.outboxDays) } },
              { status: 'failed', updatedAt: { lt: before(policy.outboxDays * 2) } },
            ],
          },
        })
      ).count,
      audit: await this.deleteInBatches('AuditLog', before(policy.auditDays)),
      // Só eventos de partidas terminadas: o placar final fica no Match.
      scoreEvents: await this.deleteInBatches('ScoreEvent', before(policy.scoreEventDays)),
      controlTokens: (
        await this.prisma.controlToken.deleteMany({
          where: { active: false, revokedAt: { lt: before(policy.controlTokenDays) } },
        })
      ).count,
      pairing: (await this.prisma.pairingRequest.deleteMany({ where: { expiresAt: { lt: before(1) } } })).count,
      resetIntents: (await this.prisma.resetIntent.deleteMany({ where: { expiresAt: { lt: before(1) } } })).count,
    };
    const total = Object.values(result).reduce((a, b) => a + b, 0);
    if (total) this.logger.log(`Retenção: ${JSON.stringify(result)}`);
    return result;
  }
}
