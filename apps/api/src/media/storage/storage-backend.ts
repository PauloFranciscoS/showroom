import type { GetObjectCommandOutput } from '@aws-sdk/client-s3';

/** Pedido de gravação de um buffer já validado (magic bytes) no destino configurado. */
export type PutObjectRequest = {
  establishmentId: string;
  buffer: Buffer;
  mimeType: string;
  /** Nome físico gerado (`{token}.{ext}`). */
  filename: string;
  /** Nome lógico (ex. `upload.mp4`); alguns provedores gravam-no como `filename`. */
  originalName: string;
  /** Subpasta já sanitizada (`{slug}/midia`). */
  relDir?: string;
  sourceUrl?: string;
};

/** Dados a persistir em `MediaAsset` (ou devolver, no caso do logo). */
export type StoredObject = {
  filename: string;
  url: string;
  sourceUrl: string | null;
  storageProvider: string;
};

/** Objeto remoto aberto para leitura (S3/R2). */
export type ObjectStream = {
  body: GetObjectCommandOutput['Body'];
  contentType?: string;
  contentLength?: number;
  contentRange?: string;
};

export type ConnectionTestResult = { ok: true; detail: string };

/** Operações de armazenamento por provedor usadas pelo MediaService. */
export interface StorageBackend {
  /** Grava o buffer e devolve URL/nome a persistir. */
  put(req: PutObjectRequest): Promise<StoredObject>;
  /** Lê `bucket/key` (com Range opcional). `null` = provedor sem credenciais de leitura. */
  openObject(loc: { bucket: string; key: string; range?: string }): Promise<ObjectStream | null>;
  /** Lê o objeto que corresponde a `/api/media/files/{relDir}/{filename}`. `null` = indisponível. */
  openStoredFile(relDir: string | undefined, filename: string): Promise<ObjectStream | null>;
  /** Testa escrita/leitura (ou listagem) no destino. Erros vêm traduzidos em BadRequestException. */
  testConnection(establishmentId: string): Promise<ConnectionTestResult>;
}
