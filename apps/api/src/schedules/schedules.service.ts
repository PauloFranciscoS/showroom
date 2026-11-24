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

/** 'YYYY-MM-DD' (ou vazio/nulo) → Date em meia-noite UTC, ou null. */
function parseDateOnly(value: string | null | undefined): Date | null {
  if (value == null || value === '') return null;
  return new Date(`${value}T00:00:00.000Z`);
}

/** Date (coluna DATE) → 'YYYY-MM-DD', ou null. */
function dateOnlyStr(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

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
      startsOn: dateOnlyStr(r.startsOn),
      endsOn: dateOnlyStr(r.endsOn),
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
    const startsOn = parseDateOnly(dto.startsOn);
    const endsOn = parseDateOnly(dto.endsOn);
    this.assertDateRange(startsOn, endsOn);

    const created = await this.prisma.contentSchedule.create({
      data: {
        establishmentId,
        unitId: dto.unitId,
        playlistId: dto.playlistId,
        name: dto.name.trim(),
        startMinute: dto.startMinute ?? null,
        endMinute: dto.endMinute ?? null,
        weekdays: dto.weekdays ?? [],
        startsOn,
        endsOn,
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
    const nextStartsOn = dto.startsOn === undefined ? before.startsOn : parseDateOnly(dto.startsOn);
    const nextEndsOn = dto.endsOn === undefined ? before.endsOn : parseDateOnly(dto.endsOn);
    this.assertDateRange(nextStartsOn, nextEndsOn);

    const updated = await this.prisma.contentSchedule.update({
      where: { id },
      data: {
        playlistId: dto.playlistId ?? undefined,
        name: dto.name?.trim(),
        startMinute: dto.startMinute === undefined ? undefined : dto.startMinute,
        endMinute: dto.endMinute === undefined ? undefined : dto.endMinute,
        weekdays: dto.weekdays === undefined ? undefined : dto.weekdays,
        startsOn: dto.startsOn === undefined ? undefined : nextStartsOn,
        endsOn: dto.endsOn === undefined ? undefined : nextEndsOn,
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
    const { weekday, minutes, date } = this.localNow(timezone, now);
    for (const s of schedules) {
      if (!this.inDateRange(s.startsOn, s.endsOn, date)) continue;
      if (s.weekdays.length > 0 && !s.weekdays.includes(weekday)) continue;
      if (!this.inWindow(s.startMinute, s.endMinute, minutes)) continue;
      return s.playlistId;
    }
    return null;
  }

  /** Hoje (data local 'YYYY-MM-DD') está dentro da janela de datas da campanha? */
  private inDateRange(start: Date | null, end: Date | null, today: string): boolean {
    if (start && today < dateOnlyStr(start)!) return false; // ainda não começou
    if (end && today > dateOnlyStr(end)!) return false; // já terminou
    return true;
  }

  private inWindow(start: number | null, end: number | null, minutes: number): boolean {
    if (start == null || end == null) return true; // dia todo
    if (start === end) return true;
    if (start < end) return minutes >= start && minutes < end;
    // janela que cruza a meia-noite (ex.: 22:00 → 06:00)
    return minutes >= start || minutes < end;
  }

  private localNow(
    timezone: string,
    now: Date,
  ): { weekday: number; minutes: number; date: string } {
    try {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        hour12: false,
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      const parts = fmt.formatToParts(now);
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
      const weekday = WEEKDAY_INDEX[get('weekday')] ?? now.getUTCDay();
      let hour = parseInt(get('hour'), 10);
      if (Number.isNaN(hour) || hour === 24) hour = 0;
      const minute = parseInt(get('minute'), 10) || 0;
      const date = `${get('year')}-${get('month')}-${get('day')}`;
      return { weekday, minutes: hour * 60 + minute, date };
    } catch {
      return {
        weekday: now.getUTCDay(),
        minutes: now.getUTCHours() * 60 + now.getUTCMinutes(),
        date: now.toISOString().slice(0, 10),
      };
    }
  }

  private assertWindow(start: number | null, end: number | null) {
    if ((start == null) !== (end == null)) {
      throw new BadRequestException(
        'Informe início e fim do horário, ou deixe ambos vazios para o dia todo.',
      );
    }
  }

  private assertDateRange(start: Date | null, end: Date | null) {
    if (start && end && dateOnlyStr(start)! > dateOnlyStr(end)!) {
      throw new BadRequestException('A data de início da campanha não pode ser depois da data de fim.');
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
