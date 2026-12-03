import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { generateToken } from '../common/crypto.util';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { PlaylistsService } from '../playlists/playlists.service';
import { SchedulesService } from '../schedules/schedules.service';
import { LicenseService } from '../license/license.service';
import type { DeviceStatusSummary, DeviceSyncStatus } from '@arenasport/shared';

/** Sem heartbeat há mais que isto → TV considerada offline (heartbeat ~15s). */
const ONLINE_WINDOW_MS = 90_000;

@Injectable()
export class DisplaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly playlists: PlaylistsService,
    private readonly schedules: SchedulesService,
    private readonly license: LicenseService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  list(establishmentId: string) {
    return this.prisma.displayScreen.findMany({
      where: { establishmentId },
      orderBy: { name: 'asc' },
      include: { unit: { select: { id: true, name: true } } },
    });
  }

  /** Resumo de status das TVs para o dashboard (ativas / offline / desincronizadas). */
  async statusSummary(establishmentId: string): Promise<DeviceStatusSummary> {
    const screens = await this.prisma.displayScreen.findMany({
      where: { establishmentId },
      orderBy: { name: 'asc' },
      include: { unit: { select: { id: true, name: true } } },
    });
    const now = Date.now();
    const devices = screens.map((s) => {
      const fresh = !!s.lastSeenAt && now - s.lastSeenAt.getTime() <= ONLINE_WINDOW_MS;
      let status: DeviceSyncStatus;
      if (!fresh) status = 'offline';
      else if (s.syncedVersion < s.contentVersion) status = 'desynced';
      else status = 'active';
      return {
        id: s.id,
        name: s.name,
        unitId: s.unitId ?? null,
        unitName: s.unit?.name ?? null,
        status,
        connectionStatus: s.connectionStatus,
        lastSeenAt: s.lastSeenAt ? s.lastSeenAt.toISOString() : null,
        paired: !!s.deviceToken,
      };
    });
    return {
      total: devices.length,
      active: devices.filter((d) => d.status === 'active').length,
      offline: devices.filter((d) => d.status === 'offline').length,
      desynced: devices.filter((d) => d.status === 'desynced').length,
      devices,
    };
  }

  async create(
    establishmentId: string,
    data: { name: string; unitId?: string | null },
    actor?: AuditActor,
  ) {
    await this.license.assertActive(establishmentId);
    const unitId = data.unitId?.trim() || null;
    if (unitId) {
      await this.assertUnit(establishmentId, unitId);
      await this.license.assertCanAttachDevice(establishmentId, unitId);
    }
    const created = await this.prisma.displayScreen.create({
      data: {
        establishmentId,
        name: data.name.trim(),
        unitId,
        playlist: [],
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'DisplayScreen',
        entityId: created.id,
        summary: `TV divulgação criada: ${created.name}`,
        after: created,
      });
    }
    return created;
  }

  async update(
    establishmentId: string,
    id: string,
    data: {
      name?: string;
      message?: string | null;
      playlist?: string[];
      playlistId?: string | null;
      unitId?: string | null;
      withAudio?: boolean;
    },
    actor?: AuditActor,
  ) {
    const before = await this.getOwned(establishmentId, id);
    if (data.playlist) {
      await this.assertMedia(establishmentId, data.playlist);
    }
    if (data.playlistId) {
      await this.playlists.get(establishmentId, data.playlistId);
    }

    // Novo vínculo de unidade: valida posse e trava de licença (ignora o próprio dispositivo).
    let nextUnitId: string | null | undefined;
    if (data.unitId !== undefined) {
      nextUnitId = data.unitId === null || data.unitId === '' ? null : data.unitId;
      if (nextUnitId && nextUnitId !== before.unitId) {
        await this.assertUnit(establishmentId, nextUnitId);
        await this.license.assertCanAttachDevice(establishmentId, nextUnitId, id);
      }
    }

    // Conteúdo efetivo mudou? (faixa, playlist própria, legado, unidade ou áudio)
    const contentChanged =
      data.message !== undefined ||
      data.playlist !== undefined ||
      data.playlistId !== undefined ||
      data.withAudio !== undefined ||
      (nextUnitId !== undefined && nextUnitId !== before.unitId);

    const updated = await this.prisma.displayScreen.update({
      where: { id },
      data: {
        name: data.name?.trim(),
        message: data.message === undefined ? undefined : data.message,
        playlist: data.playlist !== undefined ? data.playlist : undefined,
        playlistId:
          data.playlistId === undefined
            ? undefined
            : data.playlistId === null || data.playlistId === ''
              ? null
              : data.playlistId,
        unitId: nextUnitId,
        withAudio: data.withAudio !== undefined ? data.withAudio : undefined,
        contentVersion: contentChanged ? { increment: 1 } : undefined,
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'DisplayScreen',
        entityId: id,
        summary: `TV divulgação atualizada: ${updated.name}`,
        before,
        after: updated,
      });
    }
    return updated;
  }

  /**
   * Excluir TV vinculada exige senha de um administrador do estabelecimento.
   */
  async remove(
    establishmentId: string,
    id: string,
    adminPassword: string | undefined,
    actor?: AuditActor,
  ) {
    const before = await this.getOwned(establishmentId, id);
    if (before.deviceToken) {
      if (!adminPassword) {
        throw new ForbiddenException(
          'TV vinculada: informe a senha de um administrador para excluir',
        );
      }
      await this.assertAdminPassword(establishmentId, adminPassword);
    }
    await this.prisma.displayScreen.delete({ where: { id } });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'DisplayScreen',
        entityId: id,
        summary: `TV divulgação removida: ${before.name}${before.deviceToken ? ' (vinculada)' : ''}`,
        before,
      });
    }
    return { ok: true };
  }

  private async assertAdminPassword(establishmentId: string, password: string) {
    const admins = await this.prisma.user.findMany({
      where: {
        establishmentId,
        role: { in: ['owner', 'admin'] },
      },
    });
    for (const admin of admins) {
      if (await bcrypt.compare(password, admin.passwordHash)) return;
    }
    throw new UnauthorizedException('Senha de administrador inválida');
  }

  async pair(establishmentId: string, id: string, code: string, actor?: AuditActor) {
    const screen = await this.getOwned(establishmentId, id);
    const pairing = await this.prisma.pairingRequest.findUnique({
      where: { code: code.toUpperCase() },
    });
    if (!pairing || pairing.consumedAt || pairing.expiresAt < new Date()) {
      throw new BadRequestException('Código de pareamento inválido ou expirado');
    }

    if (screen.deviceToken) {
      await this.realtime.revokeDeviceToken(screen.deviceToken);
    }

    const deviceToken = generateToken(32);
    const updated = await this.prisma.displayScreen.update({
      where: { id: screen.id },
      data: {
        deviceToken,
        pairingCode: code.toUpperCase(),
        connectionStatus: 'offline',
        lastSeenAt: null,
        // Ao parear, a TV recebe o estado atual → marca como sincronizada.
        syncedVersion: screen.contentVersion,
      },
    });

    await this.prisma.pairingRequest.update({
      where: { id: pairing.id },
      data: { consumedAt: new Date() },
    });

    const state = await this.buildState(updated.id);
    this.realtime.emitPaired(code.toUpperCase(), {
      kind: 'display',
      deviceToken,
      displayId: updated.id,
      name: updated.name,
      state,
    });

    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'DisplayScreen',
        entityId: id,
        summary: `TV divulgação vinculada: ${updated.name}`,
        before: { paired: false },
        after: { paired: true },
      });
    }

    return { ok: true, displayId: updated.id, deviceToken };
  }

  async unpair(establishmentId: string, id: string, actor?: AuditActor) {
    const before = await this.getOwned(establishmentId, id);
    if (before.deviceToken) {
      await this.realtime.revokeDeviceToken(before.deviceToken);
    }
    await this.prisma.displayScreen.update({
      where: { id },
      data: {
        deviceToken: null,
        pairingCode: null,
        connectionStatus: 'offline',
        lastSeenAt: null,
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'DisplayScreen',
        entityId: id,
        summary: `TV divulgação desvinculada: ${before.name}`,
        before: { paired: true },
        after: { paired: false },
      });
    }
    return { ok: true };
  }

  async authByToken(deviceToken: string) {
    const screen = await this.prisma.displayScreen.findUnique({ where: { deviceToken } });
    if (!screen) throw new NotFoundException('Display não encontrado');
    await this.prisma.displayScreen.update({
      where: { id: screen.id },
      // Ao entregar o estado, a TV fica em dia com a versão de conteúdo atual.
      data: { connectionStatus: 'online', lastSeenAt: new Date(), syncedVersion: screen.contentVersion },
    });
    return { ok: true, kind: 'display' as const, state: await this.buildState(screen.id) };
  }

  async heartbeat(deviceToken: string) {
    const screen = await this.prisma.displayScreen.findUnique({ where: { deviceToken } });
    if (!screen) throw new NotFoundException('Display não encontrado');
    await this.prisma.displayScreen.update({
      where: { id: screen.id },
      data: { connectionStatus: 'online', lastSeenAt: new Date(), syncedVersion: screen.contentVersion },
    });
    return { ok: true, state: await this.buildState(screen.id) };
  }

  async buildState(id: string) {
    const screen = await this.prisma.displayScreen.findUnique({ where: { id } });
    if (!screen) throw new NotFoundException('Display não encontrado');

    // Licença: inadimplência/expiração/invalidez bloqueia a reprodução (TV fica sem conteúdo).
    const licenseStatus = await this.license.status(screen.establishmentId);
    const licenseBlocked =
      licenseStatus === 'blocked' || licenseStatus === 'expired' || licenseStatus === 'invalid';
    if (licenseBlocked) {
      return {
        id: screen.id,
        name: screen.name,
        message: screen.message,
        playlistId: null,
        playlist: [] as Awaited<ReturnType<PlaylistsService['resolveItems']>>,
        contentVersion: screen.contentVersion,
        licenseBlocked: true,
        licenseStatus,
        serverTime: new Date().toISOString(),
      };
    }

    const est = await this.prisma.establishment.findUnique({
      where: { id: screen.establishmentId },
      select: { defaultPlaylistId: true, timezone: true },
    });

    let playlist: Awaited<ReturnType<PlaylistsService['resolveItems']>> = [];
    let effectivePlaylistId: string | null = null;

    // 1. Agendamento de conteúdo ativo na unidade do dispositivo (signage).
    if (screen.unitId) {
      effectivePlaylistId = await this.schedules.resolveActivePlaylistId(
        screen.establishmentId,
        screen.unitId,
        est?.timezone || 'America/Sao_Paulo',
      );
    }
    // 2. Playlist própria do dispositivo.
    if (!effectivePlaylistId) effectivePlaylistId = screen.playlistId;
    // 3. Playlist padrão do estabelecimento.
    if (!effectivePlaylistId) effectivePlaylistId = est?.defaultPlaylistId ?? null;

    if (effectivePlaylistId) {
      const pl = await this.prisma.playlist.findFirst({
        where: { id: effectivePlaylistId, establishmentId: screen.establishmentId },
      });
      if (pl) {
        playlist = await this.playlists.resolveItems(screen.establishmentId, pl.items, {
          withAudio: screen.withAudio,
        });
      }
    } else {
      const ids = Array.isArray(screen.playlist) ? (screen.playlist as string[]) : [];
      const legacyItems = ids.map((mediaAssetId) => ({
        kind: 'media' as const,
        mediaAssetId,
      }));
      playlist = await this.playlists.resolveItems(screen.establishmentId, legacyItems, {
        withAudio: screen.withAudio,
      });
    }

    return {
      id: screen.id,
      name: screen.name,
      message: screen.message,
      playlistId: effectivePlaylistId,
      playlist,
      withAudio: screen.withAudio,
      contentVersion: screen.contentVersion,
      licenseBlocked: false,
      licenseStatus,
      serverTime: new Date().toISOString(),
    };
  }

  private async getOwned(establishmentId: string, id: string) {
    const screen = await this.prisma.displayScreen.findFirst({
      where: { id, establishmentId },
    });
    if (!screen) throw new NotFoundException('Ecrã não encontrado');
    return screen;
  }

  private async assertUnit(establishmentId: string, unitId: string) {
    const unit = await this.prisma.unit.findFirst({ where: { id: unitId, establishmentId } });
    if (!unit) throw new BadRequestException('Unidade inválida');
  }

  private async assertMedia(establishmentId: string, ids: string[]) {
    if (ids.length === 0) return;
    const count = await this.prisma.mediaAsset.count({
      where: { establishmentId, id: { in: ids } },
    });
    if (count !== ids.length) {
      throw new BadRequestException('Playlist contém mídia inválida');
    }
  }
}
