import { BadRequestException } from '@nestjs/common';
import type { GdriveService } from '../gdrive.service';
import type { MediaConfig } from './media-config';
import type {
  ConnectionTestResult,
  ObjectStream,
  PutObjectRequest,
  StorageBackend,
  StoredObject,
} from './storage-backend';

/** Google Drive (OAuth do estabelecimento). Sem conta vinculada, só aceita URLs importadas. */
export class GdriveStorageBackend implements StorageBackend {
  constructor(
    private readonly cfg: MediaConfig,
    private readonly gdrive: GdriveService,
  ) {}

  async put(req: PutObjectRequest): Promise<StoredObject> {
    const filename = req.originalName || req.filename;
    if (req.sourceUrl && (!req.buffer.length || !this.cfg.gdrive?.refreshToken)) {
      return { filename, url: req.sourceUrl, sourceUrl: req.sourceUrl, storageProvider: 'gdrive' };
    }
    if (!this.cfg.gdrive?.refreshToken) {
      throw new BadRequestException(
        'Google Drive não vinculado — autorize em Configuração → Mídia ou use Importar URL',
      );
    }
    const uploaded = await this.gdrive.uploadFile(req.establishmentId, {
      buffer: req.buffer,
      mimetype: req.mimeType,
      originalname: filename,
      subfolder: req.relDir,
    });
    return {
      filename,
      url: uploaded.webContentLink || uploaded.webViewLink,
      sourceUrl: req.sourceUrl || uploaded.webViewLink,
      storageProvider: 'gdrive',
    };
  }

  async openObject(): Promise<ObjectStream | null> {
    return null;
  }

  async openStoredFile(): Promise<ObjectStream | null> {
    return null;
  }

  /** Erros do Google seguem sem tradução (comportamento histórico). */
  testConnection(establishmentId: string): Promise<ConnectionTestResult> {
    return this.gdrive.testConnection(establishmentId);
  }
}
