import { uploadedFileSecurityHeaders } from './file-type.util';
import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsOptional, IsString, IsUrl, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { createReadStream, existsSync, statSync } from 'fs';
import { contentTypeForFilename } from './logo-upload.util';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { MediaService } from './media.service';
import { GdriveService } from './gdrive.service';

class AssignDto {
  @IsOptional()
  @IsString()
  mediaAssetId?: string | null;

  @IsOptional()
  @IsString()
  playlistId?: string | null;

  /** none | video | playlist */
  @IsOptional()
  @IsString()
  mode?: 'none' | 'video' | 'playlist';
}

class FromUrlDto {
  @IsString()
  @IsUrl({ require_protocol: true })
  @MinLength(8)
  url!: string;
}

type ActorUser = { establishmentId: string; userId: string; email?: string };

@Controller('media')
export class MediaController {
  constructor(
    private readonly media: MediaService,
    private readonly gdrive: GdriveService,
  ) {}

  private actor(user: ActorUser) {
    return {
      establishmentId: user.establishmentId,
      userId: user.userId,
      email: user.email,
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  list(@CurrentUser() user: ActorUser) {
    return this.media.list(user.establishmentId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Get('gdrive/auth-url')
  async gdriveAuthUrl(@CurrentUser() user: ActorUser) {
    return { url: await this.gdrive.getAuthUrl(user.establishmentId) };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Post('gdrive/disconnect')
  gdriveDisconnect(@CurrentUser() user: ActorUser) {
    return this.gdrive.disconnect(user.establishmentId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Post('test-connection')
  testConnection(@CurrentUser() user: ActorUser) {
    return this.media.testConnection(user.establishmentId);
  }

  @Get('gdrive/callback')
  async gdriveCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ) {
    if (!code || !state) {
      return res.status(400).send('Código OAuth em falta');
    }
    try {
      await this.gdrive.handleCallback(code, state);
      const adminUrl = process.env.ADMIN_PUBLIC_URL || 'http://localhost:3000';
      return res.redirect(`${adminUrl.replace(/\/$/, '')}/settings#midia`);
    } catch (e) {
      return res
        .status(400)
        .send(e instanceof Error ? e.message : 'Falha no OAuth Google Drive');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 80 * 1024 * 1024 } }),
  )
  upload(@CurrentUser() user: ActorUser, @UploadedFile() file: Express.Multer.File) {
    return this.media.upload(user.establishmentId, file, this.actor(user));
  }

  /** Descarrega de um URL externo (superfície SSRF, mesmo com safeFetch): só administradores. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Post('from-url')
  fromUrl(@CurrentUser() user: ActorUser, @Body() dto: FromUrlDto) {
    return this.media.importFromUrl(user.establishmentId, dto.url, this.actor(user));
  }

  @UseGuards(JwtAuthGuard)
  @Put(':id/file')
  @UseInterceptors(
    FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 80 * 1024 * 1024 } }),
  )
  replace(
    @CurrentUser() user: ActorUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.media.replaceFile(user.establishmentId, id, file, this.actor(user));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('owner', 'admin')
  @Delete(':id')
  remove(@CurrentUser() user: ActorUser, @Param('id') id: string) {
    return this.media.remove(user.establishmentId, id, this.actor(user));
  }

  @UseGuards(JwtAuthGuard)
  @Post('assign/:courtId')
  assign(
    @CurrentUser() user: ActorUser,
    @Param('courtId') courtId: string,
    @Body() dto: AssignDto,
  ) {
    return this.media.assignToCourt(user.establishmentId, courtId, {
      mode: dto.mode,
      mediaAssetId: dto.mediaAssetId ?? null,
      playlistId: dto.playlistId ?? null,
    });
  }

  @Get('playback/:id')
  async playback(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const range = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const out = await this.media.openPlayback(id, range);
    if (out.kind === 'file') {
      return this.sendLocal(res, out.path, out.contentType, range);
    }
    const body = out.body as { pipe?: (dest: Response) => void } | undefined;
    if (!body || typeof body.pipe !== 'function') {
      return res.status(502).json({ message: 'Armazenamento não devolveu o vídeo' });
    }
    res.status(out.status);
    res.setHeader('Content-Type', out.contentType);
    this.applySecurityHeaders(res, out.contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (out.contentRange) res.setHeader('Content-Range', out.contentRange);
    if (out.contentLength != null) res.setHeader('Content-Length', String(out.contentLength));
    body.pipe(res);
  }

  private sendLocal(res: Response, path: string, contentType: string, range?: string) {
    const size = statSync(path).size;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    this.applySecurityHeaders(res, contentType);
    if (range) {
      const match = /^bytes=(\d{1,15})-(\d{0,15})$/.exec(range.trim());
      const start = match ? Number(match[1]) : 0;
      const end = Math.min(match && match[2] ? Number(match[2]) : size - 1, size - 1);
      if (start >= size || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`);
        return res.end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      return createReadStream(path, { start, end }).pipe(res);
    }
    res.setHeader('Content-Length', String(size));
    return createReadStream(path).pipe(res);
  }

  private applySecurityHeaders(res: Response, contentType: string) {
    for (const [k, v] of Object.entries(uploadedFileSecurityHeaders(contentType))) {
      res.setHeader(k, v);
    }
  }

  private sanitizeRelativePath(parts: string[]) {
    return parts
      .map((s) => s.replace(/[^a-zA-Z0-9._-]/g, ''))
      .filter(Boolean)
      .join('/');
  }

  private async streamPublicFile(relativePath: string, res: Response) {
    try {
      const out = await this.media.openPublicRelativeFile(relativePath);
      if (out.kind === 'file') {
        const type = contentTypeForFilename(relativePath.split('/').pop() || relativePath);
        // Só servimos tipos de mídia conhecidos — nunca ficheiros arbitrários do disco.
        if (type === 'application/octet-stream') {
          return res.status(404).json({ message: 'Arquivo não encontrado' });
        }
        res.setHeader('Content-Type', type);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        this.applySecurityHeaders(res, type);
        return createReadStream(out.path).pipe(res);
      }
      const body = out.body as { pipe?: (dest: Response) => void } | undefined;
      if (!body || typeof body.pipe !== 'function') {
        return res.status(502).json({ message: 'Armazenamento não devolveu o ficheiro' });
      }
      res.setHeader('Content-Type', out.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      this.applySecurityHeaders(res, out.contentType);
      return body.pipe(res);
    } catch (e) {
      if (e instanceof NotFoundException) {
        return res.status(404).json({ message: 'Arquivo não encontrado' });
      }
      throw e;
    }
  }

  @Get('files/:seg1/:seg2/:filename')
  fileThree(
    @Param('seg1') seg1: string,
    @Param('seg2') seg2: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const rel = this.sanitizeRelativePath([seg1, seg2, filename]);
    return this.streamPublicFile(rel, res);
  }

  @Get('files/:seg1/:filename')
  fileTwo(@Param('seg1') seg1: string, @Param('filename') filename: string, @Res() res: Response) {
    const rel = this.sanitizeRelativePath([seg1, filename]);
    return this.streamPublicFile(rel, res);
  }

  @Get('files/:filename')
  fileOne(@Param('filename') filename: string, @Res() res: Response) {
    const rel = this.sanitizeRelativePath([filename]);
    return this.streamPublicFile(rel, res);
  }

  /** Caminhos mais profundos (ex.: `{slug}/logo/{ficheiro}`) ou legado com segmentos extra. */
  @Get('files/:seg1/:seg2/:seg3/:filename')
  fileFour(
    @Param('seg1') seg1: string,
    @Param('seg2') seg2: string,
    @Param('seg3') seg3: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const rel = this.sanitizeRelativePath([seg1, seg2, seg3, filename]);
    return this.streamPublicFile(rel, res);
  }
}
