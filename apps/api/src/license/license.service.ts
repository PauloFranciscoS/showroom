import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  forwardRef,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import type { LicenseInfo, LicenseStatus } from '@arenasport/shared';

/** Claims de uma chave de licença (payload assinado pelo serviço de licenciamento). */
export interface LicenseClaims {
  plan: string;
  maxUnits: number;
  maxDevicesPerUnit: number;
  /** ISO 8601 ou null (sem expiração). */
  expiresAt: string | null;
  /** Nome/slug do cliente a quem a licença foi emitida. */
  licensedTo: string | null;
}

type EstLicenseRow = {
  id: string;
  licensePlan: string;
  maxUnits: number;
  maxDevicesPerUnit: number;
  licenseKey: string | null;
  licenseStatus: string;
  licenseExpiresAt: Date | null;
  licensedTo: string | null;
};

/**
 * Segredo de assinatura das chaves. O serviço paralelo de licenciamento assina com o MESMO
 * segredo; o sistema principal verifica localmente (offline). Em produção vem do ambiente.
 */
function signingSecret(): string | null {
  const secret = process.env.LICENSE_SIGNING_SECRET?.trim();
  return secret || null;
}

function webhookSecret(): string | null {
  const secret = (process.env.LICENSE_WEBHOOK_SECRET || process.env.LICENSE_SIGNING_SECRET)?.trim();
  return secret || null;
}

const WEBHOOK_SKEW_MS = 5 * 60 * 1000;
const seenWebhookSigs = new Map<string, number>();

export type LicenseWebhookBody = {
  event: string;
  licenseKey: string;
  status: string;
  plan?: string;
  maxUnits?: number;
  maxDevicesPerUnit?: number;
  expiresAt?: string | null;
  licensedTo?: string | null;
};

/** Texto canônico assinado pelos dois lados. A ordem dos campos é o contrato. */
export function licenseWebhookCanonical(body: LicenseWebhookBody): string {
  return [
    body.event,
    body.licenseKey.trim(),
    body.status,
    body.plan ?? '',
    body.maxUnits ?? '',
    body.maxDevicesPerUnit ?? '',
    body.expiresAt ?? '',
    body.licensedTo ?? '',
  ].join('\n');
}

/**
 * Licença/plano do cliente (signage). Duas camadas:
 *  - limites do plano: nº de Unidades (`maxUnits`) e de Dispositivos por Unidade (`maxDevicesPerUnit`);
 *  - estado da conta: `active` | `trial` | `blocked` (inadimplência) | `expired` | `invalid`.
 * Os valores vivem no próprio `Establishment` (um deploy por cliente) e podem ser definidos por
 * uma chave assinada (ativação) ou pela sincronização com o painel de licenças.
 */
@Injectable()
export class LicenseService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  private async establishment(establishmentId: string): Promise<EstLicenseRow> {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: {
        id: true,
        licensePlan: true,
        maxUnits: true,
        maxDevicesPerUnit: true,
        licenseKey: true,
        licenseStatus: true,
        licenseExpiresAt: true,
        licensedTo: true,
      },
    });
    if (!est) throw new NotFoundException('Estabelecimento não encontrado');
    return est;
  }

  /** Estado efetivo: bloqueio manual > expiração por validade > estado guardado. */
  private effectiveStatus(est: EstLicenseRow): LicenseStatus {
    if (est.licenseStatus === 'blocked') return 'blocked';
    if (est.licenseStatus === 'invalid') return 'invalid';
    if (est.licenseExpiresAt && est.licenseExpiresAt.getTime() < Date.now()) return 'expired';
    const s = est.licenseStatus as LicenseStatus;
    return s === 'trial' ? 'trial' : 'active';
  }

  /**
   * Verifica uma chave de licença assinada: `<base64url(payload)>.<base64url(hmacSHA256)>`.
   * Verificação offline (HMAC com o segredo partilhado). Não consulta a rede.
   */
  verifyKey(key: string): { valid: boolean; reason?: string; claims?: LicenseClaims } {
    const secret = signingSecret();
    if (!secret) {
      return { valid: false, reason: 'LICENSE_SIGNING_SECRET não está configurado neste ambiente.' };
    }
    const raw = (key || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { valid: false, reason: 'Formato de chave inválido.' };
    }
    const [payloadB64, sigB64] = parts;
    const expected = createHmac('sha256', secret).update(payloadB64).digest('base64url');
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { valid: false, reason: 'Assinatura da chave não confere.' };
    }
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    } catch {
      return { valid: false, reason: 'Conteúdo da chave ilegível.' };
    }
    const plan = typeof payload.plan === 'string' && payload.plan.trim() ? payload.plan.trim() : 'standard';
    const maxUnits = Number(payload.maxUnits);
    const maxDevicesPerUnit = Number(payload.maxDevicesPerUnit);
    if (!Number.isInteger(maxUnits) || maxUnits < 1 || !Number.isInteger(maxDevicesPerUnit) || maxDevicesPerUnit < 1) {
      return { valid: false, reason: 'Limites da chave inválidos.' };
    }
    const expiresAt = typeof payload.expiresAt === 'string' ? payload.expiresAt : null;
    if (expiresAt && Number.isNaN(Date.parse(expiresAt))) {
      return { valid: false, reason: 'Data de validade da chave inválida.' };
    }
    const licensedTo = typeof payload.licensedTo === 'string' ? payload.licensedTo : null;
    return { valid: true, claims: { plan, maxUnits, maxDevicesPerUnit, expiresAt, licensedTo } };
  }

  /** Ativa uma chave: valida, aplica plano/limites/validade e guarda a chave. 400 se inválida. */
  async activate(establishmentId: string, key: string): Promise<LicenseInfo> {
    await this.establishment(establishmentId);
    const res = this.verifyKey(key);
    if (!res.valid || !res.claims) {
      throw new BadRequestException(res.reason || 'Chave de licença inválida.');
    }
    const c = res.claims;
    const expired = c.expiresAt ? Date.parse(c.expiresAt) < Date.now() : false;
    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: {
        licenseKey: key.trim(),
        licensePlan: c.plan,
        maxUnits: c.maxUnits,
        maxDevicesPerUnit: c.maxDevicesPerUnit,
        licenseExpiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
        licensedTo: c.licensedTo,
        licenseValidatedAt: new Date(),
        licenseStatus: expired ? 'expired' : 'active',
      },
    });
    await this.prisma.displayScreen.updateMany({
      where: { establishmentId },
      data: { contentVersion: { increment: 1 } },
    });
    this.realtime.emitDisplayRefresh(establishmentId);
    return this.getLicense(establishmentId);
  }

  async getLicense(establishmentId: string): Promise<LicenseInfo> {
    const est = await this.establishment(establishmentId);
    const units = await this.prisma.unit.findMany({
      where: { establishmentId, archivedAt: null },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, _count: { select: { displays: true } } },
    });
    return {
      plan: est.licensePlan,
      status: this.effectiveStatus(est),
      keyConfigured: Boolean(est.licenseKey),
      expiresAt: est.licenseExpiresAt ? est.licenseExpiresAt.toISOString() : null,
      licensedTo: est.licensedTo,
      maxUnits: est.maxUnits,
      maxDevicesPerUnit: est.maxDevicesPerUnit,
      usage: {
        units: units.length,
        unitsRemaining: Math.max(0, est.maxUnits - units.length),
        devicesByUnit: units.map((u) => ({
          unitId: u.id,
          unitName: u.name,
          devices: u._count.displays,
          remaining: Math.max(0, est.maxDevicesPerUnit - u._count.displays),
        })),
      },
    };
  }

  /** Estado efetivo da licença (para TV/painel sem montar o uso todo). */
  async status(establishmentId: string): Promise<LicenseStatus> {
    const est = await this.establishment(establishmentId);
    return this.effectiveStatus(est);
  }

  /**
   * Aplica um corte vindo da central. Exige HMAC de timestamp + texto canônico
   * e recusa carimbo fora de 5 minutos ou assinatura já vista.
   */
  async applyWebhook(
    body: LicenseWebhookBody,
    timestampHeader: string | undefined,
    signatureHeader: string | undefined,
  ): Promise<{ ok: true }> {
    const secret = webhookSecret();
    if (!secret) {
      throw new ServiceUnavailableException('LICENSE_WEBHOOK_SECRET não está configurado.');
    }
    const timestamp = Number(timestampHeader);
    if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > WEBHOOK_SKEW_MS) {
      throw new UnauthorizedException('Carimbo do webhook fora da janela.');
    }
    const signature = (signatureHeader || '').trim();
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}\n${licenseWebhookCanonical(body)}`)
      .digest('hex');
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Assinatura do webhook não confere.');
    }
    const now = Date.now();
    for (const [sig, exp] of seenWebhookSigs) {
      if (exp < now) seenWebhookSigs.delete(sig);
    }
    if (seenWebhookSigs.has(signature)) {
      throw new UnauthorizedException('Webhook repetido.');
    }
    seenWebhookSigs.set(signature, now + WEBHOOK_SKEW_MS);

    const remote = body.status === 'revoked' ? 'blocked' : body.status;
    const allowed = new Set(['active', 'trial', 'blocked', 'expired', 'invalid']);
    if (!allowed.has(remote)) {
      throw new BadRequestException('Status de licença desconhecido.');
    }
    const licenseKey = body.licenseKey.trim();
    const est = await this.prisma.establishment.findFirst({
      where: { licenseKey },
      select: { id: true },
    });
    if (!est) throw new NotFoundException('Licença não ativada neste deploy.');

    const expiresAt =
      typeof body.expiresAt === 'string' && !Number.isNaN(Date.parse(body.expiresAt))
        ? new Date(body.expiresAt)
        : body.expiresAt === null
          ? null
          : undefined;

    await this.prisma.establishment.update({
      where: { id: est.id },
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
    await this.prisma.displayScreen.updateMany({
      where: { establishmentId: est.id },
      data: { contentVersion: { increment: 1 } },
    });
    this.realtime.emitDisplayRefresh(est.id);
    return { ok: true };
  }

  /** Lança 403 quando a conta não está ativa (inadimplente/expirada/inválida). */
  async assertActive(establishmentId: string): Promise<void> {
    const est = await this.establishment(establishmentId);
    const st = this.effectiveStatus(est);
    if (st === 'blocked') {
      throw new ForbiddenException(
        'Licença bloqueada por falta de pagamento. Regularize o pagamento para voltar a operar.',
      );
    }
    if (st === 'expired') {
      throw new ForbiddenException('Licença expirada. Renove a licença para voltar a operar.');
    }
    if (st === 'invalid') {
      throw new ForbiddenException('Licença inválida. Ative uma chave válida nas Configurações.');
    }
  }

  /** Lança 403 se cadastrar mais uma Unidade estourar o plano. */
  async assertCanCreateUnit(establishmentId: string): Promise<void> {
    const est = await this.establishment(establishmentId);
    const count = await this.prisma.unit.count({
      where: { establishmentId, archivedAt: null },
    });
    if (count >= est.maxUnits) {
      throw new ForbiddenException(
        `Limite do plano ${est.licensePlan}: máximo de ${est.maxUnits} unidade(s). Remova uma unidade ou faça upgrade do plano.`,
      );
    }
  }

  /**
   * Lança 403 se vincular mais um dispositivo à unidade estourar o plano.
   * `excludeDeviceId` ignora o próprio dispositivo (ao reatribuir sem mudar de unidade).
   */
  async assertCanAttachDevice(
    establishmentId: string,
    unitId: string,
    excludeDeviceId?: string,
  ): Promise<void> {
    const est = await this.establishment(establishmentId);
    const count = await this.prisma.displayScreen.count({
      where: {
        establishmentId,
        unitId,
        ...(excludeDeviceId ? { id: { not: excludeDeviceId } } : {}),
      },
    });
    if (count >= est.maxDevicesPerUnit) {
      throw new ForbiddenException(
        `Limite do plano ${est.licensePlan}: máximo de ${est.maxDevicesPerUnit} dispositivo(s) por unidade.`,
      );
    }
  }
}
