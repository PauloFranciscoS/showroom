import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

@Injectable()
export class SchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(establishmentId: string) {
    const rows = await this.prisma.contentSchedule.findMany({
      where: { establishmentId },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      include: {
        unit: { select: { name: true } },
        playlist: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      unitId: r.unitId,
      unitName: r.unit?.name ?? null,
      playlistId: r.playlistId,
      playlistName: r.playlist?.name ?? null,
      name: r.name,
      startMinute: r.startMinute,
      endMinute: r.endMinute,
      weekdays: r.weekdays,
      priority: r.priority,
      active: r.active,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async create(establishmentId: string, dto: CreateScheduleDto, actor?: AuditActor) {
    await this.assertUnit(establishmentId, dto.unitId);
    await this.assertPlaylist(establishmentId, dto.playlistId);
    this.assertWindow(dto.startMinute ?? null, dto.endMinute ?? null);

    const created = await this.prisma.contentSchedule.create({
      data: {
        establishmentId,
        unitId: dto.unitId,
        playlistId: dto.playlistId,
        name: dto.name.trim(),
        startMinute: dto.startMinute ?? null,
        endMinute: dto.endMinute ?? null,
        weekdays: dto.weekdays ?? [],
        priority: dto.priority ?? 0,
        active: dto.active ?? true,
      },
    });
    await this.bumpUnit(dto.unitId);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'ContentSchedule',
        entityId: created.id,
        summary: `Agendamento criado: ${created.name}`,
        after: created,
      });
    }
    return created;
  }

  async update(establishmentId: string, id: string, dto: UpdateScheduleDto, actor?: AuditActor) {
    const before = await this.getOwned(establishmentId, id);
    if (dto.playlistId) await this.assertPlaylist(establishmentId, dto.playlistId);
    const nextStart = dto.startMinute === undefined ? before.startMinute : dto.startMinute;
    const nextEnd = dto.endMinute === undefined ? before.endMinute : dto.endMinute;
    this.assertWindow(nextStart, nextEnd);

    const updated = await this.prisma.contentSchedule.update({
      where: { id },
      data: {
        playlistId: dto.playlistId ?? undefined,
        name: dto.name?.trim(),
        startMinute: dto.startMinute === undefined ? undefined : dto.startMinute,
        endMinute: dto.endMinute === undefined ? undefined : dto.endMinute,
        weekdays: dto.weekdays === undefined ? undefined : dto.weekdays,
        priority: dto.priority ?? undefined,
        active: dto.active ?? undefined,
      },
    });
    await this.bumpUnit(updated.unitId);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'ContentSchedule',
        entityId: id,
        summary: `Agendamento atualizado: ${updated.name}`,
        before,
        after: updated,
      });
    }
    return updated;
  }

  async remove(establishmentId: string, id: string, actor?: AuditActor) {
    const before = await this.getOwned(establishmentId, id);
    await this.prisma.contentSchedule.delete({ where: { id } });
    await this.bumpUnit(before.unitId);
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'ContentSchedule',
        entityId: id,
        summary: `Agendamento removido: ${before.name}`,
        before,
      });
    }
    return { ok: true };
  }

  /**
   * Playlist que deve estar no ar numa unidade neste instante, segundo os agendamentos
   * ativos (dia da semana + janela de horário, no fuso do estabelecimento). Nulo se nenhum.
   * Maior `priority` vence; empate → mais recente.
   */
  async resolveActivePlaylistId(
    establishmentId: string,
    unitId: string,
    timezone: string,
    now: Date = new Date(),
  ): Promise<string | null> {
    const schedules = await this.prisma.contentSchedule.findMany({
      where: { establishmentId, unitId, active: true },
      orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
    });
    if (schedules.length === 0) return null;
    const { weekday, minutes } = this.localNow(timezone, now);
    for (const s of schedules) {
      if (s.weekdays.length > 0 && !s.weekdays.includes(weekday)) continue;
      if (!this.inWindow(s.startMinute, s.endMinute, minutes)) continue;
      return s.playlistId;
    }
    return null;
  }

  private inWindow(start: number | null, end: number | null, minutes: number): boolean {
    if (start == null || end == null) return true; // dia todo
    if (start === end) return true;
    if (start < end) return minutes >= start && minutes < end;
    // janela que cruza a meia-noite (ex.: 22:00 → 06:00)
    return minutes >= start || minutes < end;
  }

  private localNow(timezone: string, now: Date): { weekday: number; minutes: number } {
    try {
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour12: false,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      const parts = fmt.formatToParts(now);
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
      const weekday = WEEKDAY_INDEX[get('weekday')] ?? now.getUTCDay();
      let hour = parseInt(get('hour'), 10);
      if (Number.isNaN(hour) || hour === 24) hour = 0;
      const minute = parseInt(get('minute'), 10) || 0;
      return { weekday, minutes: hour * 60 + minute };
    } catch {
      return { weekday: now.getUTCDay(), minutes: now.getUTCHours() * 60 + now.getUTCMinutes() };
    }
  }

  private assertWindow(start: number | null, end: number | null) {
    if ((start == null) !== (end == null)) {
      throw new BadRequestException(
        'Informe início e fim do horário, ou deixe ambos vazios para o dia todo.',
      );
    }
  }

  private async bumpUnit(unitId: string) {
    await this.prisma.displayScreen.updateMany({
      where: { unitId },
      data: { contentVersion: { increment: 1 } },
    });
  }

  private async getOwned(establishmentId: string, id: string) {
    const row = await this.prisma.contentSchedule.findFirst({ where: { id, establishmentId } });
    if (!row) throw new NotFoundException('Agendamento não encontrado');
    return row;
  }

  private async assertUnit(establishmentId: string, unitId: string) {
    const unit = await this.prisma.unit.findFirst({ where: { id: unitId, establishmentId } });
    if (!unit) throw new BadRequestException('Unidade inválida');
  }

  private async assertPlaylist(establishmentId: string, playlistId: string) {
    const pl = await this.prisma.playlist.findFirst({ where: { id: playlistId, establishmentId } });
    if (!pl) throw new BadRequestException('Playlist inválida');
  }
}
