import { openConfig } from '../common/secret-box';
import { safeFetch } from '../common/safe-fetch';
import {
  assertMediaLibraryFile,
  assertSafeSvg,
  detectFileType,
  safeExtension,
} from './file-type.util';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  forwardRef,
  Logger,
} from '@nestjs/common';
import { existsSync } from 'fs';
import { join, extname } from 'path';
import type { MediaAsset } from '@prisma/client';
import { WsEvents } from '@arenasport/shared';
import { PrismaService } from '../prisma/prisma.service';
import { CourtStateService } from '../court-state/court-state.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { generateToken } from '../common/crypto.util';
import { asJson } from '../common/json.util';
import { GdriveService } from './gdrive.service';
import { storageObjectKey, type PlaybackConfig } from './playback-url';
import { assertLogoUpload, contentTypeForFilename } from './logo-upload.util';
import { storedObjectLeafFromResult } from './stored-object-leaf.util';
import {
  addConfiguredRoot,
  createStorageBackend,
  defaultLocalDir,
  envMediaRoots,
  findFileByLeaf,
  findInRoots,
  isObjectNotFoundError,
  publicFilesUrl,
  removeLocalFile,
  resolveFilePath,
  sanitizeRelativeDir,
  splitRelativePath,
  type MediaConfig,
  type ObjectStream,
  type StorageBackend,
} from './storage';

export type { MediaConfig } from './storage';

/** Pastas dentro de `{destino}/{slug-estabelecimento}/`. */
export const MEDIA_LOGO_SUBDIR = 'logo';
export const MEDIA_LIBRARY_SUBDIR = 'midia';

export type MediaStorageCategory = 'logo' | 'midia';

const LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);

/**
 * Regras de negócio da mídia (MediaAsset, auditoria, playlists, quadras).
 * Gravação/leitura por provedor fica em `./storage` (local, rede, S3, R2, Google Drive).
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly courtState: CourtStateService,
    private readonly audit: AuditService,
    private readonly gdrive: GdriveService,
    @Inject(forwardRef(() => RealtimeGateway))
    private readonly realtime: RealtimeGateway,
  ) {}

  async getMediaConfig(establishmentId: string): Promise<MediaConfig> {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { mediaConfig: true },
    });
    const cfg = est?.mediaConfig
      ? openConfig('mediaConfig', asJson<MediaConfig>(est.mediaConfig))
      : null;
    return cfg || { provider: 'local', localPath: defaultLocalDir() };
  }

  private backendFor(cfg: MediaConfig): StorageBackend {
    return createStorageBackend(cfg, { gdrive: this.gdrive });
  }

  private guessExt(filename: string, mimeType: string, sourceUrl?: string) {
    if (filename.includes('.')) return safeExtension(filename.split('.').pop());
    if (sourceUrl) {
      try {
        const p = new URL(sourceUrl).pathname;
        const e = extname(p).replace('.', '');
        if (e) return safeExtension(e);
      } catch {
        /* ignore */
      }
    }
    if (mimeType.startsWith('video/')) return 'mp4';
    if (mimeType.startsWith('image/')) return 'jpg';
    return 'bin';
  }

  private sanitizePathSegment(input: string, max = 64) {
    const s = input
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, max);
    return s || 'estabelecimento';
  }

  private async establishmentRootFolder(establishmentId: string) {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { slug: true, name: true },
    });
    if (!est) throw new NotFoundException('Estabelecimento não encontrado');
    if (est.slug?.trim()) return this.sanitizePathSegment(est.slug);
    if (est.name?.trim()) return this.sanitizePathSegment(est.name);
    return this.sanitizePathSegment(establishmentId.slice(0, 12));
  }

  /** Ex.: `minha-arena/logo` ou `minha-arena/midia`. */
  async relativeStorageDir(establishmentId: string, category: MediaStorageCategory) {
    const root = await this.establishmentRootFolder(establishmentId);
    const leaf = category === 'logo' ? MEDIA_LOGO_SUBDIR : MEDIA_LIBRARY_SUBDIR;
    return `${root}/${leaf}`;
  }

  /** URL pública (proxy admin) para ficheiro local/rede ou fallback S3/R2 via `/api/media/files/…`. */
  publicUrlForStoredFile(relativeDir: string | undefined, filename: string) {
    return publicFilesUrl(relativeDir, filename);
  }

  private async storeBuffer(
    establishmentId: string,
    buffer: Buffer,
    mimeType: string,
    originalName: string,
    sourceUrl?: string,
    storageCategory: MediaStorageCategory = 'midia',
    persistAsset = true,
  ): Promise<MediaAsset | { url: string; filename: string; mimeType: string }> {
    const cfg = await this.getMediaConfig(establishmentId);
    const ext = this.guessExt(originalName, mimeType, sourceUrl);
    const filename = `${generateToken(8)}.${ext}`;
    const relDir = sanitizeRelativeDir(
      await this.relativeStorageDir(establishmentId, storageCategory),
    );

    const stored = await this.backendFor(cfg).put({
      establishmentId,
      buffer,
      mimeType,
      filename,
      originalName,
      relDir,
      sourceUrl,
    });

    if (!persistAsset) {
      return { url: stored.url, filename: stored.filename, mimeType };
    }
    return this.prisma.mediaAsset.create({
      data: {
        establishmentId,
        filename: stored.filename,
        mimeType,
        url: stored.url,
        sourceUrl: stored.sourceUrl,
        storageProvider: stored.storageProvider,
      },
    });
  }

  private storeMediaAsset(
    establishmentId: string,
    buffer: Buffer,
    mimeType: string,
    originalName: string,
    sourceUrl?: string,
  ) {
    return this.storeBuffer(
      establishmentId,
      buffer,
      mimeType,
      originalName,
      sourceUrl,
      'midia',
      true,
    ) as Promise<MediaAsset>;
  }

  list(establishmentId: string, take = 200) {
    return this.prisma.mediaAsset.findMany({
      where: { establishmentId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(take, 1), 500),
    });
  }

  async upload(
    establishmentId: string,
    file: { originalname: string; mimetype: string; buffer: Buffer },
    actor?: AuditActor,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Ficheiro em falta');
    const type = assertMediaLibraryFile(file.buffer);
    const created = await this.storeMediaAsset(
      establishmentId,
      file.buffer,
      type.mime,
      `upload.${type.ext}`,
    );
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'MediaAsset',
        entityId: created.id,
        summary: `Mídia enviada: ${created.filename}`,
        after: created,
      });
    }
    return created;
  }

  /** Grava em `{destino}/{slug}/logo/` sem criar item na biblioteca de vídeos. */
  async uploadLogo(
    establishmentId: string,
    file: { originalname: string; mimetype: string; buffer: Buffer },
  ) {
    assertLogoUpload(file);
    const detected = detectFileType(file.buffer);
    if (!detected || !LOGO_TYPES.has(detected.mime)) {
      throw new BadRequestException('Logo: use PNG, JPEG, WebP ou SVG.');
    }
    if (detected.mime === 'image/svg+xml') assertSafeSvg(file.buffer);
    const mimeType = detected.mime;
    const relDir = await this.relativeStorageDir(establishmentId, 'logo');
    const stored = await this.storeBuffer(
      establishmentId,
      file.buffer,
      mimeType,
      `logo.${detected.ext}`,
      undefined,
      'logo',
      false,
    );
    const leaf = storedObjectLeafFromResult(stored);
    return this.publicUrlForStoredFile(relDir, leaf);
  }

  async importFromUrl(establishmentId: string, url: string, actor?: AuditActor) {
    // safeFetch: bloqueia IPs internos (também após DNS e redirects) e limita o tamanho em streaming.
    const res = await safeFetch(url, { maxBytes: 80 * 1024 * 1024, timeoutMs: 60_000 });
    if (res.status < 200 || res.status >= 300) {
      throw new BadRequestException(`Falha ao descarregar (${res.status})`);
    }
    const type = assertMediaLibraryFile(res.body);
    const created = await this.storeMediaAsset(
      establishmentId,
      res.body,
      type.mime,
      `remote.${type.ext}`,
      res.finalUrl,
    );
    if (actor) {
      await this.audit.log({
        actor,
        action: 'create',
        entityType: 'MediaAsset',
        entityId: created.id,
        summary: `Mídia importada de URL: ${created.filename}`,
        after: created,
      });
    }
    return created;
  }

  async replaceFile(
    establishmentId: string,
    id: string,
    file: { originalname: string; mimetype: string; buffer: Buffer },
    actor?: AuditActor,
  ) {
    const before = await this.prisma.mediaAsset.findFirst({
      where: { id, establishmentId },
    });
    if (!before) throw new NotFoundException('Mídia não encontrada');
    if (!file?.buffer?.length) throw new BadRequestException('Ficheiro em falta');
    const type = assertMediaLibraryFile(file.buffer);

    const created = await this.storeMediaAsset(
      establishmentId,
      file.buffer,
      type.mime,
      `upload.${type.ext}`,
    );

    await this.prisma.court.updateMany({
      where: { mediaAssetId: id, establishmentId },
      data: { mediaAssetId: created.id },
    });

    // Atualiza playlists de displays que referenciam o id antigo
    const displays = await this.prisma.displayScreen.findMany({
      where: { establishmentId },
    });
    for (const d of displays) {
      const pl = Array.isArray(d.playlist) ? (d.playlist as string[]) : [];
      if (!pl.includes(id)) continue;
      await this.prisma.displayScreen.update({
        where: { id: d.id },
        data: { playlist: pl.map((x) => (x === id ? created.id : x)) },
      });
    }

    if (before.storageProvider === 'local' || before.storageProvider === 'network') {
      try {
        if (!before.url.startsWith('http')) removeLocalFile(before.filename);
      } catch (e) {
        // O registo é substituído na mesma; o ficheiro órfão fica no disco.
        this.logger.warn(`Não foi possível apagar ${before.filename}: ${e instanceof Error ? e.message : e}`);
      }
    }
    await this.prisma.mediaAsset.delete({ where: { id } });

    if (actor) {
      await this.audit.log({
        actor,
        action: 'update',
        entityType: 'MediaAsset',
        entityId: created.id,
        summary: `Mídia substituída: ${before.filename} → ${created.filename}`,
        before,
        after: created,
      });
    }
    return created;
  }

  async remove(establishmentId: string, id: string, actor?: AuditActor) {
    const before = await this.prisma.mediaAsset.findFirst({
      where: { id, establishmentId },
    });
    if (!before) throw new NotFoundException('Mídia não encontrada');
    await this.prisma.court.updateMany({
      where: { mediaAssetId: id },
      data: { mediaAssetId: null },
    });
    await this.prisma.mediaAsset.delete({ where: { id } });
    if (actor) {
      await this.audit.log({
        actor,
        action: 'delete',
        entityType: 'MediaAsset',
        entityId: id,
        summary: `Mídia removida: ${before.filename}`,
        before,
      });
    }
    return { ok: true };
  }

  async assignToCourt(
    establishmentId: string,
    courtId: string,
    input: { mode?: 'none' | 'video' | 'playlist'; mediaAssetId?: string | null; playlistId?: string | null },
  ) {
    const court = await this.prisma.court.findFirst({ where: { id: courtId, establishmentId, archivedAt: null } });
    if (!court) throw new NotFoundException('Quadra não encontrada');

    const mode =
      input.mode ||
      (input.playlistId ? 'playlist' : input.mediaAssetId ? 'video' : 'none');

    let mediaAssetId: string | null = null;
    let playlistId: string | null = null;

    if (mode === 'video') {
      mediaAssetId = input.mediaAssetId || null;
      if (!mediaAssetId) throw new BadRequestException('Escolha um vídeo.');
      const media = await this.prisma.mediaAsset.findFirst({
        where: { id: mediaAssetId, establishmentId },
      });
      if (!media) throw new NotFoundException('Mídia não encontrada');
    } else if (mode === 'playlist') {
      playlistId = input.playlistId || null;
      if (!playlistId) throw new BadRequestException('Escolha uma playlist.');
      const playlist = await this.prisma.playlist.findFirst({
        where: { id: playlistId, establishmentId },
      });
      if (!playlist) throw new NotFoundException('Playlist não encontrada');
    }

    await this.prisma.court.update({
      where: { id: courtId },
      data: { mediaAssetId, playlistId },
    });
    const snapshot = await this.courtState.buildSnapshot(courtId);
    this.realtime.emitToCourt(courtId, WsEvents.STATE_UPDATE, snapshot);
    return snapshot;
  }

  /**
   * Lê o ficheiro para a TV, com Range. R2/S3 usam as credenciais do estabelecimento,
   * mesmo quando o URL gravado é o endpoint privado.
   */
  async openPlayback(id: string, rangeHeader?: string) {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw new NotFoundException('Mídia não encontrada');

    const localName = asset.url.startsWith('/api/media/files/')
      ? asset.url.replace(/^\/api\/media\/files\//, '') || asset.filename
      : null;
    if (
      localName &&
      (asset.storageProvider === 'local' ||
        asset.storageProvider === 'network' ||
        asset.url.startsWith('/api/media/files/'))
    ) {
      const path = await this.resolveFilePathForEstablishment(localName, asset.establishmentId);
      if (!existsSync(path)) throw new NotFoundException('Arquivo não encontrado');
      return { kind: 'file' as const, path, contentType: asset.mimeType || 'video/mp4' };
    }

    const cfg = await this.getMediaConfig(asset.establishmentId);
    const located = storageObjectKey(asset.url, cfg as PlaybackConfig);
    const bucket =
      located?.bucket ||
      (cfg.provider === 's3' ? cfg.s3?.bucket : cfg.cloudflare?.bucket) ||
      '';
    const key = located?.key || '';
    if (!bucket || !key) {
      throw new NotFoundException('Vídeo sem caminho no armazenamento');
    }

    const out = await this.backendFor(cfg).openObject({ bucket, key, range: rangeHeader });
    if (!out) {
      throw new BadRequestException('Armazenamento sem credenciais para reproduzir o vídeo');
    }
    return {
      kind: 'object' as const,
      body: out.body,
      contentType: asset.mimeType || out.contentType || 'application/octet-stream',
      contentLength: out.contentLength,
      contentRange: out.contentRange,
      status: rangeHeader ? 206 : 200,
    };
  }

  resolveFilePath(relativePath: string) {
    return resolveFilePath(relativePath);
  }

  private async collectMediaRootsAsync() {
    const roots = envMediaRoots();
    const ests = await this.prisma.establishment.findMany({ select: { mediaConfig: true } });
    for (const e of ests) {
      addConfiguredRoot(roots, e.mediaConfig ? asJson<MediaConfig>(e.mediaConfig) : null);
    }
    return roots;
  }

  /** Procura ficheiro em todos os destinos de mídia conhecidos (servir `/api/media/files/…`). */
  async resolveFilePathAny(relativePath: string) {
    const { safe, leaf } = splitRelativePath(relativePath);
    const roots = await this.collectMediaRootsAsync();
    const direct = findInRoots(roots, safe, leaf);
    if (direct) return direct;
    for (const root of roots) {
      const hit = findFileByLeaf(root, leaf, 5);
      if (hit && existsSync(hit)) return hit;
    }
    return join(defaultLocalDir(), safe || leaf);
  }

  /**
   * Abre ficheiro servido em `/api/media/files/…` (local, rede ou S3/R2 quando o URL gravado era remoto).
   */
  async openPublicRelativeFile(relativePath: string) {
    const { segments, safe, leaf } = splitRelativePath(relativePath);
    const path = await this.resolveFilePathAny(safe);
    if (existsSync(path)) {
      return {
        kind: 'file' as const,
        path,
        contentType: contentTypeForFilename(leaf),
      };
    }

    const slug = segments[0];
    const est = slug
      ? await this.prisma.establishment.findFirst({
          where: { OR: [{ slug }, { slug: slug.toLowerCase() }] },
          select: { id: true },
        })
      : null;
    if (!est) {
      throw new NotFoundException('Arquivo não encontrado');
    }

    const cfg = await this.getMediaConfig(est.id);
    const relDir = segments.slice(0, -1).join('/');
    const filename = leaf;
    let out: ObjectStream | null;
    try {
      out = await this.backendFor(cfg).openStoredFile(relDir || undefined, filename);
    } catch (e: unknown) {
      if (isObjectNotFoundError(e)) throw new NotFoundException('Arquivo não encontrado');
      throw e;
    }
    if (!out) {
      throw new NotFoundException('Arquivo não encontrado');
    }
    return {
      kind: 'object' as const,
      body: out.body,
      contentType: contentTypeForFilename(filename) || out.contentType || 'application/octet-stream',
    };
  }

  /** Procura ficheiro local/rede nos caminhos configurados por estabelecimento. */
  async resolveFilePathForEstablishment(relativePath: string, establishmentId: string) {
    const { safe, leaf } = splitRelativePath(relativePath);
    const cfg = await this.getMediaConfig(establishmentId);
    const roots = envMediaRoots();
    addConfiguredRoot(roots, cfg);
    return findInRoots(roots, safe, leaf) ?? resolveFilePath(relativePath);
  }

  /**
   * Testa o provider activo em mediaConfig (escrita/leitura ou listagem).
   * Rede: o path tem de estar montado no contentor; credenciais SMB são só metadados.
   */
  async testConnection(establishmentId: string): Promise<{ ok: true; detail: string }> {
    const cfg = await this.getMediaConfig(establishmentId);
    return this.backendFor(cfg).testConnection(establishmentId);
  }
}
