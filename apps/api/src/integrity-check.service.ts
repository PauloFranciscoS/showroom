import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

/** Garantias criadas em SQL manual (migração 20261118120000_integrity_constraints). */
const REQUIRED = [
  { kind: 'constraint', name: 'booking_no_overlap', what: 'reservas sem sobreposição' },
  { kind: 'index', name: 'court_session_one_active', what: 'uma sessão ativa por quadra' },
] as const;

/**
 * A migração não falha se houver dados antigos em conflito — só avisa.
 * Este serviço torna isso visível: log de erro no arranque e `integrity` no /health.
 */
@Injectable()
export class IntegrityCheckService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IntegrityCheckService.name);
  missing: string[] = [];

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    try {
      this.missing = await this.check();
      if (this.missing.length) {
        this.logger.error(
          `Garantias do banco em falta: ${this.missing.join(', ')}. ` +
            'Há dados em conflito — corrija-os e reaplique o SQL da migração 20261118120000_integrity_constraints.',
        );
      }
    } catch (e) {
      this.logger.error(`Verificação de integridade falhou: ${e instanceof Error ? e.message : e}`);
    }
  }

  async check(): Promise<string[]> {
    const constraints = await this.prisma.$queryRaw<Array<{ name: string }>>`
      SELECT conname AS name FROM pg_constraint WHERE conname = ANY(${REQUIRED.map((r) => r.name)})`;
    const indexes = await this.prisma.$queryRaw<Array<{ name: string }>>`
      SELECT indexname AS name FROM pg_indexes WHERE indexname = ANY(${REQUIRED.map((r) => r.name)})`;
    const present = new Set([...constraints, ...indexes].map((r) => r.name));
    return REQUIRED.filter((r) => !present.has(r.name)).map((r) => `${r.name} (${r.what})`);
  }
}
