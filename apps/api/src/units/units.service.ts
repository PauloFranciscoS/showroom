import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { LicenseService } from '../license/license.service';
import { CreateUnitDto } from './dto/create-unit.dto';
import { UpdateUnitDto } from './dto/update-unit.dto';

@Injectable()
export class UnitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly license: LicenseService,
  ) {}

  async list(establishmentId: string) {
    const units = await this.prisma.unit.findMany({
      where: { establishmentId, archivedAt: null },
      orderBy: { name: 'asc' },
      include: { _count: { select: { displays: true } } },
    });
    return units.map((u) => ({
      id: u.id,
      name: u.name,
      address: u.address,
      notes: u.notes,
      archivedAt: u.archivedAt,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      deviceCount: u._count.displays,
    }));
  }

  async get(establishmentId: string, id: string) {
    const unit = await this.prisma.unit.findFirst({ where: { id, establishmentId } });
    if (!unit) throw new NotFoundException('Unidade não encontrada');
    return unit;
  }

  async create(establishmentId: string, dto: CreateUnitDto, actor?: AuditActor) {
    await this.license.assertActive(establishmentId);
    await this.license.assertCanCreateUnit(establishmentId);
    const created = await this.prisma.unit.create({
      data: {
        establishmentId,
        name: dto.name.trim(),
        address: dto.address?.trim() || null,
        notes: dto.notes?.trim() || null,
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'Unit',
        entityId: created.id,
        summary: `Unidade criada: ${created.name}`,
        after: created,
      });
    }
    return created;
  }

  async update(establishmentId: string, id: string, dto: UpdateUnitDto, actor?: AuditActor) {
    const before = await this.get(establishmentId, id);
    const updated = await this.prisma.unit.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        address:
          dto.address === undefined ? undefined : dto.address === null ? null : dto.address.trim() || null,
        notes:
          dto.notes === undefined ? undefined : dto.notes === null ? null : dto.notes.trim() || null,
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Unit',
        entityId: id,
        summary: `Unidade atualizada: ${updated.name}`,
        before,
        after: updated,
      });
    }
    return updated;
  }

  async remove(establishmentId: string, id: string, actor?: AuditActor) {
    const before = await this.get(establishmentId, id);
    // Dispositivos vinculados ficam sem unidade (FK SET NULL); agendamentos da unidade são apagados (cascade).
    await this.prisma.unit.delete({ where: { id } });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'Unit',
        entityId: id,
        summary: `Unidade removida: ${before.name}`,
        before,
      });
    }
    return { ok: true };
  }
}
