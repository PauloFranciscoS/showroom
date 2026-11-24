import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { LicenseInfo } from '@arenasport/shared';

/**
 * Licença/plano do cliente (signage). Travas em dois níveis:
 *  - máximo de Unidades cadastradas (`maxUnits`);
 *  - máximo de Dispositivos (TVs) por Unidade (`maxDevicesPerUnit`).
 * Os limites vivem no próprio `Establishment` (um deploy por cliente).
 */
@Injectable()
export class LicenseService {
  constructor(private readonly prisma: PrismaService) {}

  private async establishment(establishmentId: string) {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { id: true, licensePlan: true, maxUnits: true, maxDevicesPerUnit: true },
    });
    if (!est) throw new NotFoundException('Estabelecimento não encontrado');
    return est;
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

  async updateLimits(
    establishmentId: string,
    data: { plan?: string; maxUnits?: number; maxDevicesPerUnit?: number },
  ): Promise<LicenseInfo> {
    await this.establishment(establishmentId);
    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: {
        licensePlan: data.plan?.trim() || undefined,
        maxUnits: data.maxUnits ?? undefined,
        maxDevicesPerUnit: data.maxDevicesPerUnit ?? undefined,
      },
    });
    return this.getLicense(establishmentId);
  }
}
