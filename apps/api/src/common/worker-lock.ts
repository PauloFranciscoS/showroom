import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Executa um tick de worker periódico com duas garantias:
 * - sem reentrância no mesmo processo (tick lento não se sobrepõe ao próximo);
 * - um único executor entre réplicas da API, via **lease** na tabela `WorkerLease`.
 *
 * A lease é adquirida com um UPDATE condicional e libertada no fim — nenhuma
 * conexão do pool fica presa durante o trabalho. Se o processo morrer a meio,
 * a lease expira sozinha após `leaseMs`. Todos os tempos usam o relógio do banco
 * em UTC (as colunas são `timestamp` sem fuso, gravadas em UTC pelo Prisma).
 */
export class WorkerLock {
  private running = false;
  private readonly logger: Logger;
  private readonly holder = `${process.pid}-${randomUUID()}`;

  constructor(
    private readonly prisma: PrismaService,
    private readonly name: string,
    private readonly leaseMs = 5 * 60_000,
  ) {
    this.logger = new Logger(`Worker:${name}`);
  }

  async run(fn: () => Promise<void>): Promise<boolean> {
    if (this.running) return false;
    this.running = true;
    try {
      if (!(await this.acquire())) return false;
      try {
        await fn();
      } finally {
        await this.release();
      }
      return true;
    } catch (e) {
      this.logger.error(`Tick falhou: ${e instanceof Error ? e.stack || e.message : String(e)}`);
      return false;
    } finally {
      this.running = false;
    }
  }

  private async acquire(): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ name: string }>>`
      INSERT INTO "WorkerLease" (name, holder, "lockedUntil")
      VALUES (${this.name}, ${this.holder}, (NOW() AT TIME ZONE 'UTC') + (${this.leaseMs} * INTERVAL '1 millisecond'))
      ON CONFLICT (name) DO UPDATE
        SET holder = EXCLUDED.holder, "lockedUntil" = EXCLUDED."lockedUntil"
        WHERE "WorkerLease"."lockedUntil" < (NOW() AT TIME ZONE 'UTC')
      RETURNING name`;
    return rows.length === 1;
  }

  private async release(): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE "WorkerLease" SET "lockedUntil" = (NOW() AT TIME ZONE 'UTC')
      WHERE name = ${this.name} AND holder = ${this.holder}`;
  }
}
