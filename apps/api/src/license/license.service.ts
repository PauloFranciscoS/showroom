import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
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
function signingSecret(): string {
  return process.env.LICENSE_SIGNING_SECRET?.trim() || 'dev-license-signing-secret';
}

/**
 * Licença/plano do cliente (signage). Duas camadas:
 *  - limites do plano: nº de Unidades (`maxUnits`) e de Dispositivos por Unidade (`maxDevicesPerUnit`);
 *  - estado da conta: `active` | `trial` | `blocked` (inadimplência) | `expired` | `invalid`.
 * Os valores vivem no próprio `Establishment` (um deploy por cliente) e podem ser definidos por
 * uma chave assinada (ativação) ou manualmente pelo dono (override/teste).
 */
@Injectable()
export class LicenseService {
  constructor(private readonly prisma: PrismaService) {}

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
    const raw = (key || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { valid: false, reason: 'Formato de chave inválido.' };
    }
    const [payloadB64, sigB64] = parts;
    const expected = createHmac('sha256', signingSecret()).update(payloadB64).digest('base64url');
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

  /** Ajuste manual (dono): plano, limites, estado e validade. Usado como override/teste. */
  async updateLimits(
    establishmentId: string,
    data: {
      plan?: string;
      maxUnits?: number;
      maxDevicesPerUnit?: number;
      status?: LicenseStatus;
      expiresAt?: string | null;
      licensedTo?: string | null;
    },
  ): Promise<LicenseInfo> {
    await this.establishment(establishmentId);
    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: {
        licensePlan: data.plan?.trim() || undefined,
        maxUnits: data.maxUnits ?? undefined,
        maxDevicesPerUnit: data.maxDevicesPerUnit ?? undefined,
        licenseStatus: data.status ?? undefined,
        licenseExpiresAt:
          data.expiresAt === undefined ? undefined : data.expiresAt ? new Date(data.expiresAt) : null,
        licensedTo: data.licensedTo === undefined ? undefined : data.licensedTo,
      },
    });
    return this.getLicense(establishmentId);
  }
}
