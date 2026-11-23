import { openConfig, sealConfig } from '../common/secret-box';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Readable } from 'stream';
// Só o cliente do Drive (o `googleapis` completo trazia ~950 ficheiros de tipos e esgotava a memória do build).
import { auth as googleAuth, drive as googleDrive } from '@googleapis/drive';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { asJson } from '../common/json.util';
import type { MediaConfig } from './media.service';

@Injectable()
export class GdriveService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveOAuthCreds(establishmentId?: string) {
    let clientId = process.env.GDRIVE_CLIENT_ID || '';
    let clientSecret = process.env.GDRIVE_CLIENT_SECRET || '';
    if (establishmentId) {
      const est = await this.prisma.establishment.findUnique({
        where: { id: establishmentId },
        select: { mediaConfig: true },
      });
      const cfg = est?.mediaConfig ? openConfig('mediaConfig', asJson<MediaConfig>(est.mediaConfig)) : null;
      if (cfg?.gdrive?.clientId) clientId = cfg.gdrive.clientId;
      if (cfg?.gdrive?.clientSecret) clientSecret = cfg.gdrive.clientSecret;
    }
    const redirectUri =
      process.env.GDRIVE_REDIRECT_URI || 'http://localhost:3001/api/media/gdrive/callback';
    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        'Google Drive: informe Client ID e Secret em Configuração → Mídia, ou defina GDRIVE_CLIENT_ID / GDRIVE_CLIENT_SECRET no servidor.',
      );
    }
    return { clientId, clientSecret, redirectUri };
  }

  private async oauthClient(establishmentId?: string) {
    const { clientId, clientSecret, redirectUri } = await this.resolveOAuthCreds(establishmentId);
    return new googleAuth.OAuth2(clientId, clientSecret, redirectUri);
  }

  async getAuthUrl(establishmentId: string) {
    const client = await this.oauthClient(establishmentId);
    return client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: [
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/drive.metadata.readonly',
      ],
      state: establishmentId,
    });
  }

  async handleCallback(code: string, establishmentId: string) {
    const client = await this.oauthClient(establishmentId);
    const { tokens } = await client.getToken(code);
    if (!tokens.refresh_token && !tokens.access_token) {
      throw new BadRequestException('OAuth Google Drive sem tokens');
    }

    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { mediaConfig: true },
    });
    const prev = (est?.mediaConfig || {}) as MediaConfig;
    const next: MediaConfig = {
      ...prev,
      provider: 'gdrive',
      gdrive: {
        ...prev.gdrive,
        refreshToken: tokens.refresh_token || prev.gdrive?.refreshToken,
        accessToken: tokens.access_token || undefined,
        connected: true,
      },
    };

    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: { mediaConfig: sealConfig('mediaConfig', next) as unknown as Prisma.InputJsonValue },
    });

    return { ok: true, connected: true };
  }

  async disconnect(establishmentId: string) {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { mediaConfig: true },
    });
    const prev = (est?.mediaConfig || {}) as MediaConfig;
    const next: MediaConfig = {
      ...prev,
      gdrive: {
        ...prev.gdrive,
        refreshToken: undefined,
        accessToken: undefined,
        connected: false,
      },
    };
    await this.prisma.establishment.update({
      where: { id: establishmentId },
      data: { mediaConfig: sealConfig('mediaConfig', next) as unknown as Prisma.InputJsonValue },
    });
    return { ok: true, connected: false };
  }

  async testConnection(establishmentId: string): Promise<{ ok: true; detail: string }> {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { mediaConfig: true },
    });
    const cfg = est?.mediaConfig ? openConfig('mediaConfig', asJson<MediaConfig>(est.mediaConfig)) : null;
    const refresh = cfg?.gdrive?.refreshToken;
    if (!refresh) {
      throw new BadRequestException('Google Drive não vinculado — autorize a conta primeiro');
    }
    const client = await this.oauthClient(establishmentId);
    client.setCredentials({ refresh_token: refresh });
    const drive = googleDrive({ version: 'v3', auth: client });
    const folderId = cfg?.gdrive?.folderId;
    if (folderId) {
      const meta = await drive.files.get({
        fileId: folderId,
        fields: 'id, name, mimeType',
      });
      return {
        ok: true,
        detail: `Pasta OK: ${meta.data.name || folderId}`,
      };
    }
    await drive.files.list({ pageSize: 1, fields: 'files(id)' });
    return { ok: true, detail: 'Conta Google Drive acessível (raiz)' };
  }

  private async ensureSubfolder(
    drive: ReturnType<typeof googleDrive>,
    name: string,
    rootParentId?: string,
  ): Promise<string> {
    const safeName = name.replace(/'/g, "\\'");
    const parentFilter = rootParentId ? `'${rootParentId}' in parents and ` : '';
    const q = `${parentFilter}name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    const listed = await drive.files.list({ q, fields: 'files(id)', pageSize: 1 });
    const existing = listed.data.files?.[0]?.id;
    if (existing) return existing;
    const created = await drive.files.create({
      requestBody: {
        name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: rootParentId ? [rootParentId] : undefined,
      },
      fields: 'id',
    });
    const id = created.data.id;
    if (!id) throw new BadRequestException('Falha ao criar pasta no Drive');
    return id;
  }

  async uploadFile(
    establishmentId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string; subfolder?: string },
  ): Promise<{ fileId: string; webViewLink: string; webContentLink?: string }> {
    const est = await this.prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: { mediaConfig: true },
    });
    const cfg = est?.mediaConfig ? openConfig('mediaConfig', asJson<MediaConfig>(est.mediaConfig)) : null;
    const refresh = cfg?.gdrive?.refreshToken;
    if (!refresh) {
      throw new BadRequestException('Google Drive não vinculado — autorize em Configuração → Mídia');
    }

    const client = await this.oauthClient(establishmentId);
    client.setCredentials({ refresh_token: refresh });
    const drive = googleDrive({ version: 'v3', auth: client });

    let parentId = cfg?.gdrive?.folderId;
    if (file.subfolder?.trim()) {
      const parts = file.subfolder
        .split('/')
        .map((p) => p.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64))
        .filter(Boolean);
      for (const part of parts) {
        parentId = await this.ensureSubfolder(drive, part, parentId);
      }
    }

    const res = await drive.files.create({
      requestBody: {
        name: file.originalname,
        parents: parentId ? [parentId] : undefined,
      },
      media: {
        mimeType: file.mimetype,
        body: BufferToStream(file.buffer),
      },
      fields: 'id, webViewLink, webContentLink',
    });

    const fileId = res.data.id;
    if (!fileId) throw new BadRequestException('Falha no upload Drive');

    await drive.permissions.create({
      fileId,
      requestBody: { role: 'reader', type: 'anyone' },
    });

    const meta = await drive.files.get({
      fileId,
      fields: 'id, webViewLink, webContentLink',
    });

    return {
      fileId,
      webViewLink: meta.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`,
      webContentLink: meta.data.webContentLink || undefined,
    };
  }
}

function BufferToStream(buffer: Buffer) {
  const stream = new Readable();
  stream.push(buffer);
  stream.push(null);
  return stream;
}
