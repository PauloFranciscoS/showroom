import { BadRequestException } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { MediaConfig } from './media-config';
import type {
  ConnectionTestResult,
  ObjectStream,
  PutObjectRequest,
  StorageBackend,
  StoredObject,
} from './storage-backend';
import { FilesystemStorageBackend, defaultLocalDir, writeUnderRoot } from './filesystem.storage';
import { assertCloudflareFields, assertS3Fields, withStorageErrors } from './storage-validation';

/** `{prefix}/{relDir}/{filename}` sem barras duplicadas no prefixo. */
export function storageKeyParts(prefix: string, relativeDir: string | undefined, filename: string) {
  const base = prefix.replace(/^\/+|\/+$/g, '');
  // Prefixo vazio = raiz do bucket (não força 'media'); evita a barra à esquerda na key.
  const parts = base ? [base] : [];
  if (relativeDir) {
    parts.push(...relativeDir.split('/').filter(Boolean));
  }
  parts.push(filename);
  return parts.join('/');
}

function r2Endpoint(accountId: string) {
  return `https://${accountId}.r2.cloudflarestorage.com`;
}

/** Cliente de leitura (playback / ficheiros públicos) com as credenciais do estabelecimento. */
export function s3ClientForConfig(cfg: MediaConfig): S3Client | null {
  if (
    cfg.provider === 'cloudflare' &&
    cfg.cloudflare?.accountId &&
    cfg.cloudflare.accessKeyId &&
    cfg.cloudflare.secretAccessKey
  ) {
    return new S3Client({
      region: 'auto',
      endpoint: r2Endpoint(cfg.cloudflare.accountId),
      credentials: {
        accessKeyId: cfg.cloudflare.accessKeyId,
        secretAccessKey: cfg.cloudflare.secretAccessKey,
      },
      forcePathStyle: true,
    });
  }
  if (cfg.provider === 's3' && cfg.s3?.accessKeyId && cfg.s3.secretAccessKey) {
    return new S3Client({
      region: cfg.s3.region || 'us-east-1',
      credentials: {
        accessKeyId: cfg.s3.accessKeyId,
        secretAccessKey: cfg.s3.secretAccessKey,
      },
    });
  }
  return null;
}

async function getObject(
  client: S3Client,
  bucket: string,
  key: string,
  range?: string,
): Promise<ObjectStream> {
  const out = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ...(range ? { Range: range } : {}),
    }),
  );
  return {
    body: out.Body,
    contentType: out.ContentType,
    contentLength: out.ContentLength,
    contentRange: out.ContentRange,
  };
}

/** Leitura comum a S3 e R2 (mesmo SDK). */
abstract class ObjectStorageBackend implements StorageBackend {
  constructor(protected readonly cfg: MediaConfig) {}

  abstract put(req: PutObjectRequest): Promise<StoredObject>;
  abstract testConnection(establishmentId: string): Promise<ConnectionTestResult>;
  protected abstract keyPrefix(): string;
  protected abstract bucket(): string | undefined;

  async openObject(loc: { bucket: string; key: string; range?: string }) {
    const client = s3ClientForConfig(this.cfg);
    if (!client) return null;
    return getObject(client, loc.bucket, loc.key, loc.range);
  }

  async openStoredFile(relDir: string | undefined, filename: string) {
    const key = storageKeyParts(this.keyPrefix(), relDir, filename);
    const bucket = this.bucket();
    const client = s3ClientForConfig(this.cfg);
    if (!bucket || !client) return null;
    return getObject(client, bucket, key);
  }
}

/** Amazon S3. Sem bucket configurado, grava no disco (comportamento histórico). */
export class S3StorageBackend extends ObjectStorageBackend {
  protected keyPrefix() {
    return this.cfg.s3?.prefix || 'media';
  }

  protected bucket() {
    return this.cfg.s3?.bucket;
  }

  async put(req: PutObjectRequest): Promise<StoredObject> {
    const s3 = this.cfg.s3;
    if (!s3?.bucket) return new FilesystemStorageBackend(this.cfg).put(req);
    const key = storageKeyParts(s3.prefix || 'media', req.relDir, req.filename);
    const client = new S3Client({
      region: s3.region || 'us-east-1',
      credentials: {
        accessKeyId: s3.accessKeyId,
        secretAccessKey: s3.secretAccessKey,
      },
    });
    await client.send(
      new PutObjectCommand({
        Bucket: s3.bucket,
        Key: key,
        Body: req.buffer,
        ContentType: req.mimeType,
      }),
    );
    const url = s3.publicBaseUrl
      ? `${s3.publicBaseUrl.replace(/\/$/, '')}/${key}`
      : `https://${s3.bucket}.s3.${s3.region}.amazonaws.com/${key}`;
    return {
      filename: req.filename,
      url,
      sourceUrl: req.sourceUrl || null,
      storageProvider: 's3',
    };
  }

  testConnection(): Promise<ConnectionTestResult> {
    return withStorageErrors(this.cfg.provider, async () => {
      assertS3Fields(this.cfg.s3);
      const s3 = this.cfg.s3!;
      const client = new S3Client({
        region: s3.region || 'us-east-1',
        credentials: {
          accessKeyId: s3.accessKeyId.trim(),
          secretAccessKey: s3.secretAccessKey.trim(),
        },
      });
      await client.send(new HeadBucketCommand({ Bucket: s3.bucket.trim() }));
      const key = `${s3.prefix || 'media'}/.arenasport-probe-${Date.now()}.txt`;
      await client.send(
        new PutObjectCommand({
          Bucket: s3.bucket.trim(),
          Key: key,
          Body: Buffer.from('ok'),
          ContentType: 'text/plain',
        }),
      );
      await client.send(new DeleteObjectCommand({ Bucket: s3.bucket.trim(), Key: key }));
      return { ok: true as const, detail: `S3 OK: bucket ${s3.bucket.trim()}` };
    });
  }
}

/**
 * Cloudflare R2. Sem credenciais: aceita URL importada, ou grava no disco e publica
 * via `{publicBaseUrl}/{pasta}/…` (sincronização externa).
 */
export class CloudflareStorageBackend extends ObjectStorageBackend {
  private folder() {
    // Vazio = raiz do bucket (pasta é opcional).
    return (this.cfg.cloudflare?.folderPath || '').replace(/^\/+|\/+$/g, '');
  }

  protected keyPrefix() {
    return this.folder();
  }

  protected bucket() {
    return this.cfg.cloudflare?.bucket;
  }

  async put(req: PutObjectRequest): Promise<StoredObject> {
    const cf = this.cfg.cloudflare;
    const folder = this.folder();
    const base = (cf?.publicBaseUrl || '').replace(/\/$/, '');
    const filename = req.originalName || req.filename;
    const hasCreds = Boolean(cf?.bucket && cf?.accessKeyId && cf?.secretAccessKey && cf?.accountId);
    if (hasCreds && req.buffer.length) {
      const key = storageKeyParts(folder, req.relDir, req.filename);
      const endpoint = r2Endpoint(cf!.accountId!);
      const client = new S3Client({
        region: 'auto',
        endpoint,
        credentials: {
          accessKeyId: cf!.accessKeyId!,
          secretAccessKey: cf!.secretAccessKey!,
        },
        forcePathStyle: true,
      });
      await client.send(
        new PutObjectCommand({
          Bucket: cf!.bucket!,
          Key: key,
          Body: req.buffer,
          ContentType: req.mimeType,
        }),
      );
      const url = base ? `${base}/${key}` : `${endpoint}/${cf!.bucket}/${key}`;
      return { filename, url, sourceUrl: req.sourceUrl || null, storageProvider: 'cloudflare' };
    }
    if (req.sourceUrl) {
      return { filename, url: req.sourceUrl, sourceUrl: req.sourceUrl, storageProvider: 'cloudflare' };
    }
    if (base && req.buffer.length) {
      writeUnderRoot(defaultLocalDir(), req.relDir, req.filename, req.buffer);
      const url = `${base}/${storageKeyParts(folder, req.relDir, req.filename)}`;
      return { filename, url, sourceUrl: null, storageProvider: 'cloudflare' };
    }
    throw new BadRequestException(
      'Cloudflare: configure a URL pública, ou as credenciais R2, ou use Importar URL',
    );
  }

  testConnection(): Promise<ConnectionTestResult> {
    return withStorageErrors(this.cfg.provider, async () => {
      assertCloudflareFields(this.cfg.cloudflare);
      const cf = this.cfg.cloudflare!;
      const client = new S3Client({
        region: 'auto',
        endpoint: r2Endpoint(cf.accountId!.trim()),
        credentials: {
          accessKeyId: cf.accessKeyId!.trim(),
          secretAccessKey: cf.secretAccessKey!.trim(),
        },
        forcePathStyle: true,
      });
      await client.send(new HeadBucketCommand({ Bucket: cf.bucket!.trim() }));
      const folder = (cf.folderPath || '').replace(/^\/+|\/+$/g, '');
      const folderLabel = folder || 'raiz do bucket';
      const pub = (cf.publicBaseUrl || '').trim();
      const publicNote = !pub
        ? ' Falta a URL pública (https://pub-….r2.dev) para a TV abrir os vídeos.'
        : /cloudflarestorage\.com/i.test(pub)
          ? ' A URL pública está com o endpoint privado do R2. Troque por https://pub-….r2.dev para a TV reproduzir.'
          : ` A TV usa ${pub.replace(/\/$/, '')}.`;
      return {
        ok: true as const,
        detail: `Cloudflare R2 ativo e a funcionar. Bucket ${cf.bucket!.trim()}, pasta ${folderLabel}.${publicNote}`,
      };
    });
  }
}
