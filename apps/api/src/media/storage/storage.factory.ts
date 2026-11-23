import type { GdriveService } from '../gdrive.service';
import { FilesystemStorageBackend } from './filesystem.storage';
import { GdriveStorageBackend } from './gdrive.storage';
import type { MediaConfig } from './media-config';
import { CloudflareStorageBackend, S3StorageBackend } from './s3.storage';
import type { StorageBackend } from './storage-backend';

export type StorageDeps = { gdrive: GdriveService };

/** Escolhe o backend pelo `provider`; desconhecido/local/network caem no disco. */
export function createStorageBackend(cfg: MediaConfig, deps: StorageDeps): StorageBackend {
  switch (cfg.provider) {
    case 's3':
      return new S3StorageBackend(cfg);
    case 'cloudflare':
      return new CloudflareStorageBackend(cfg);
    case 'gdrive':
      return new GdriveStorageBackend(cfg, deps.gdrive);
    default:
      return new FilesystemStorageBackend(cfg);
  }
}
