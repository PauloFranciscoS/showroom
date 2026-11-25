import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

type RemoteStatus = {
  status?: string;
  plan?: string;
  maxUnits?: number;
  maxDevicesPerUnit?: number;
  expiresAt?: string | null;
  licensedTo?: string | null;
};

const ALLOWED = new Set(['active', 'trial', 'blocked', 'expired', 'invalid']);

/**
 * Consulta a central de licenças e grava o status local.
 * Sem LICENSE_API_URL + LICENSE_API_KEY o job não sobe.
 * Falha de rede mantém o último estado.
 */
@Injectable()
export class LicenseSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(LicenseSyncService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    const url = process.env.LICENSE_API_URL?.trim();
    const key = process.env.LICENSE_API_KEY?.trim();
    if (!url || !key) {
      this.log.log('Poll de licença desligado (LICENSE_API_URL / LICENSE_API_KEY ausentes).');
      return;
    }
    const hours = Number(process.env.LICENSE_POLL_HOURS || 6);
    const ms = (Number.isFinite(hours) && hours > 0 ? hours : 6) * 60 * 60 * 1000;
    setTimeout(() => void this.tick(), 20_000);
    this.timer = setInterval(() => void this.tick(), ms);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    const base = process.env.LICENSE_API_URL?.trim().replace(/\/$/, '');
    const apiKey = process.env.LICENSE_API_KEY?.trim();
    if (!base || !apiKey) return;

    const rows = await this.prisma.establishment.findMany({
      where: { licenseKey: { not: null } },
      select: { id: true, licenseKey: true },
    });

    for (const row of rows) {
      const licenseKey = row.licenseKey?.trim();
      if (!licenseKey) continue;
      try {
        const res = await fetch(
          `${base}/api/v1/licenses/${encodeURIComponent(licenseKey)}/status`,
          {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(15_000),
          },
        );
        if (!res.ok) {
          this.log.warn(`Poll ${row.id} respondeu ${res.status}; estado local mantido.`);
          continue;
        }
        const body = (await res.json()) as RemoteStatus;
        const remote = body.status === 'revoked' ? 'blocked' : body.status;
        if (!remote || !ALLOWED.has(remote)) {
          this.log.warn(`Poll ${row.id} devolveu status desconhecido; estado local mantido.`);
          continue;
        }
        const expiresAt =
          typeof body.expiresAt === 'string' && !Number.isNaN(Date.parse(body.expiresAt))
            ? new Date(body.expiresAt)
            : body.expiresAt === null
              ? null
              : undefined;
        await this.prisma.establishment.update({
          where: { id: row.id },
          data: {
            licenseStatus: remote,
            licenseValidatedAt: new Date(),
            ...(body.plan ? { licensePlan: body.plan } : {}),
            ...(Number.isInteger(body.maxUnits) && (body.maxUnits as number) > 0
              ? { maxUnits: body.maxUnits }
              : {}),
            ...(Number.isInteger(body.maxDevicesPerUnit) && (body.maxDevicesPerUnit as number) > 0
              ? { maxDevicesPerUnit: body.maxDevicesPerUnit }
              : {}),
            ...(expiresAt !== undefined ? { licenseExpiresAt: expiresAt } : {}),
            ...(typeof body.licensedTo === 'string' ? { licensedTo: body.licensedTo } : {}),
          },
        });
      } catch (err) {
        this.log.warn(
          `Poll ${row.id} falhou (${err instanceof Error ? err.message : 'rede'}); estado local mantido.`,
        );
      }
    }
  }
}
