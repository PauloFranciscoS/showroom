import { openConfig } from '../common/secret-box';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { CreatePlaylistDto } from './dto/playlist.dto';
import { UpdatePlaylistDto } from './dto/playlist.dto';
import { asJson } from '../common/json.util';
import { playableAssetUrl, type PlaybackConfig } from '../media/playback-url';
import {
  defaultDuration,
  isLikelyImageUrl,
  normalizePlaylistItems,
  youtubeEmbedUrl,
  youtubeVideoId,
  type PlaylistItemInput,
  type ResolvedPlaylistItem,
} from './playlist-items.util';

@Injectable()
export class PlaylistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private normalizeTickerMessage(raw: string | null | undefined) {
    if (raw === null || raw === undefined) return null;
    const trimmed = raw.trim();
    return trimmed || null;
  }

  async list(establishmentId: string) {
    const [est, rows] = await Promise.all([
      this.prisma.establishment.findUnique({
        where: { id: establishmentId },
        select: { defaultPlaylistId: true },
      }),
      this.prisma.playlist.findMany({
        where: { establishmentId },
        orderBy: { name: 'asc' },
      }),
    ]);
    const defaultId = est?.defaultPlaylistId ?? null;
    return rows.map((p) => ({
      ...p,
      isDefault: p.id === defaultId,
    }));
  }

  async setAsDefault(establishmentId: string, id: string, actor?: AuditActor) {
    const playlist = await this.get(establishmentId, id);
    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: { defaultPlaylistId: playlist.id },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Establishment',
        entityId: establishmentId,
        summary: `Propaganda padrão: ${playlist.name}`,
        after: { defaultPlaylistId: playlist.id },
      });
    }
    return { defaultPlaylistId: playlist.id, name: playlist.name };
  }

  async get(establishmentId: string, id: string) {
    const row = await this.prisma.playlist.findFirst({
      where: { id, establishmentId },
    });
    if (!row) throw new NotFoundException('Playlist não encontrada');
    return row;
  }

  async create(establishmentId: string, dto: CreatePlaylistDto, actor?: AuditActor) {
    const items = await this.validateItems(establishmentId, dto.items || []);
    const created = await this.prisma.playlist.create({
      data: {
        establishmentId,
        name: dto.name.trim(),
        tickerMessage: this.normalizeTickerMessage(dto.tickerMessage),
        items: items as unknown as Prisma.InputJsonValue,
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'Playlist',
        entityId: created.id,
        summary: `Playlist criada: ${created.name}`,
        after: created,
      });
    }
    return created;
  }

  async update(
    establishmentId: string,
    id: string,
    dto: UpdatePlaylistDto,
    actor?: AuditActor,
  ) {
    const before = await this.get(establishmentId, id);
    const items =
      dto.items !== undefined
        ? await this.validateItems(establishmentId, dto.items)
        : undefined;
    const updated = await this.prisma.playlist.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        tickerMessage:
          dto.tickerMessage === undefined
            ? undefined
            : this.normalizeTickerMessage(dto.tickerMessage),
        items:
          items === undefined
            ? undefined
            : (items as unknown as Prisma.InputJsonValue),
      },
    });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'Playlist',
        entityId: id,
        summary: `Playlist atualizada: ${updated.name}`,
        before,
        after: updated,
      });
    }
    return updated;
  }

  async remove(establishmentId: string, id: string, actor?: AuditActor) {
    const before = await this.get(establishmentId, id);
    await this.prisma.establishment.updateMany({
      where: { id: establishmentId, defaultPlaylistId: id },
      data: { defaultPlaylistId: null },
    });
    await this.prisma.playlist.delete({ where: { id } });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'Playlist',
        entityId: id,
        summary: `Playlist removida: ${before.name}`,
        before,
      });
    }
    return { ok: true };
  }

  async resolveItems(
    establishmentId: string,
    itemsRaw: unknown,
    options?: { withAudio?: boolean },
  ): Promise<ResolvedPlaylistItem[]> {
    const items = normalizePlaylistItems(itemsRaw);
    const mediaIds = items
      .filter((i) => i.kind === 'media' && i.mediaAssetId)
      .map((i) => i.mediaAssetId!) ;
    const assets =
      mediaIds.length === 0
        ? []
        : await this.prisma.mediaAsset.findMany({
            where: { establishmentId, id: { in: mediaIds } },
          });
    const byId = new Map(assets.map((a) => [a.id, a]));
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { mediaConfig: true },
    });
    const mediaCfg = est?.mediaConfig ? openConfig('mediaConfig', asJson<PlaybackConfig>(est.mediaConfig)) : null;
    const resolved: ResolvedPlaylistItem[] = [];
    for (const item of items) {
      const durationSec = defaultDuration(item);
      if (item.kind === 'media') {
        const a = item.mediaAssetId ? byId.get(item.mediaAssetId) : null;
        if (!a) continue;
        resolved.push({
          kind: 'media',
          id: a.id,
          url: playableAssetUrl(a, mediaCfg),
          mimeType: a.mimeType,
          filename: a.filename,
          title: item.title || a.filename,
          durationSec,
        });
        continue;
      }
      if ((item.kind === 'youtube' || (item.url && youtubeVideoId(item.url))) && item.url) {
        const embedUrl = youtubeEmbedUrl(item.url, {
          muted: options?.withAudio ? false : true,
        });
        if (!embedUrl) continue;
        resolved.push({
          kind: 'youtube',
          url: item.url,
          embedUrl,
          title: item.title || 'YouTube',
          durationSec,
          mimeType: 'video/youtube',
        });
        continue;
      }
      if (item.kind === 'url' && item.url) {
        resolved.push({
          kind: 'url',
          url: item.url,
          title: item.title || item.url,
          durationSec,
          mimeType: isLikelyImageUrl(item.url) ? 'image/jpeg' : 'video/mp4',
        });
      }
    }
    return resolved;
  }

  private async validateItems(
    establishmentId: string,
    items: PlaylistItemInput[],
  ): Promise<PlaylistItemInput[]> {
    const normalized = normalizePlaylistItems(items);
    const mediaIds = normalized
      .filter((i) => i.kind === 'media')
      .map((i) => i.mediaAssetId!)
      .filter(Boolean);
    if (mediaIds.length) {
      const count = await this.prisma.mediaAsset.count({
        where: { establishmentId, id: { in: mediaIds } },
      });
      if (count !== new Set(mediaIds).size) {
        throw new BadRequestException('Playlist contém mídia inválida');
      }
    }
    for (const item of normalized) {
      if (item.kind === 'youtube' && item.url && !youtubeEmbedUrl(item.url)) {
        throw new BadRequestException(`URL YouTube inválida: ${item.url}`);
      }
    }
    return normalized;
  }
}
