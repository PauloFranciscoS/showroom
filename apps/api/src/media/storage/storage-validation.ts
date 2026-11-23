import { BadRequestException } from '@nestjs/common';
import type { MediaConfig } from './media-config';

export function fieldError(fields: Record<string, string>): never {
  throw new BadRequestException({
    message: Object.values(fields).join(' '),
    fields,
  });
}

/** Executa o teste de ligação traduzindo erros do SDK/FS em mensagens por campo. */
export async function withStorageErrors<T>(
  provider: MediaConfig['provider'],
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof BadRequestException) throw e;
    throw new BadRequestException(explainStorageError(e, provider));
  }
}

export function assertS3Fields(s3: MediaConfig['s3']) {
  const fields: Record<string, string> = {};
  if (!s3?.bucket?.trim()) fields.bucket = 'Bucket está vazio.';
  else if (looksLikeStorageUrl(s3.bucket)) {
    fields.bucket = 'Bucket inválido. Use só o nome do bucket, sem https://.';
  }
  if (!s3?.accessKeyId?.trim()) fields.accessKeyId = 'Access key está vazia.';
  else if (looksLikeStorageUrl(s3.accessKeyId)) {
    fields.accessKeyId = 'Access key está com um endereço. Cole a chave da conta AWS, sem https://.';
  }
  if (!s3?.secretAccessKey?.trim() || s3.secretAccessKey === '••••••••') {
    fields.secretAccessKey = 'Secret key está vazio. Cole o secret da conta AWS.';
  }
  if (Object.keys(fields).length) fieldError(fields);
}

export function assertCloudflareFields(cf: MediaConfig['cloudflare']) {
  const fields: Record<string, string> = {};
  const accountId = cf?.accountId?.trim() || '';
  const bucket = cf?.bucket?.trim() || '';
  const accessKeyId = cf?.accessKeyId?.trim() || '';
  const secret = cf?.secretAccessKey?.trim() || '';

  if (!accountId) {
    fields.accountId = 'Account ID R2 está vazio.';
  } else if (looksLikeStorageUrl(accountId) || !/^[a-f0-9]{32}$/i.test(accountId)) {
    fields.accountId =
      'Account ID R2 inválido. Use só os 32 caracteres, sem https:// e sem .r2.cloudflarestorage.com.';
  }

  if (!bucket) {
    fields.bucket = 'Bucket está vazio. Coloque só o nome, por exemplo sport.';
  } else if (looksLikeStorageUrl(bucket) || bucket.includes('.')) {
    fields.bucket = 'Bucket inválido. Coloque só o nome (sport), não o endereço do R2.';
  }

  if (!accessKeyId) {
    fields.accessKeyId = 'Access Key ID está vazio.';
  } else if (looksLikeStorageUrl(accessKeyId)) {
    fields.accessKeyId =
      'Este campo está com o endereço do storage. Apague e cole o Access Key ID do token (R2 → Manage R2 API Tokens). Não começa com http.';
  }

  if (!secret || secret === '••••••••') {
    fields.secretAccessKey =
      'Secret Access Key está vazio. Cole o Secret do mesmo token. Se fechou o ecrã, crie outro token.';
  } else if (looksLikeStorageUrl(secret)) {
    fields.secretAccessKey =
      'Secret Access Key está com um endereço. Cole o Secret do token R2, não a URL.';
  }

  if (cf?.publicBaseUrl?.trim() && !/^https?:\/\//i.test(cf.publicBaseUrl.trim())) {
    fields.publicBaseUrl = 'URL pública tem de começar com https:// (ex.: https://pub-….r2.dev).';
  }

  if (Object.keys(fields).length) fieldError(fields);
}

export function explainStorageError(
  e: unknown,
  provider: MediaConfig['provider'],
): { message: string; fields: Record<string, string> } {
  const err = e as {
    name?: string;
    message?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const code = `${err?.name || ''} ${err?.Code || ''} ${err?.message || ''}`.toLowerCase();
  const status = err?.$metadata?.httpStatusCode;
  const where = provider === 'cloudflare' ? 'R2' : provider === 's3' ? 'S3' : 'armazenamento';

  const pack = (field: string, message: string) => ({ message, fields: { [field]: message } });

  if (code.includes('invalidaccesskeyid') || code.includes('invalidaccesskey')) {
    return pack(
      'accessKeyId',
      `Access Key ID recusado pelo ${where}. Confira este campo (não use a URL do storage).`,
    );
  }
  if (code.includes('signaturedoesnotmatch') || code.includes('signature')) {
    const message =
      'Secret Access Key não confere com o Access Key ID. Gere o par de novo e cole os dois.';
    return { message, fields: { secretAccessKey: message, accessKeyId: message } };
  }
  if (code.includes('nosuchbucket') || (status === 404 && code.includes('bucket'))) {
    return pack('bucket', 'Bucket não existe nessa conta. Confira o nome do bucket.');
  }
  if (code.includes('accessdenied') || status === 403) {
    return pack(
      'accessKeyId',
      'Acesso negado ao bucket. O token precisa de permissão de leitura e escrita nesse bucket.',
    );
  }
  if (code.includes('enotfound') || code.includes('getaddrinfo') || code.includes('networking')) {
    return pack(
      'accountId',
      'Account ID R2 não resolveu o endpoint. Use só os 32 caracteres, sem .r2.cloudflarestorage.com.',
    );
  }
  if (code.includes('unknownerror') || code.includes('unknown') || !err?.message) {
    const message =
      'O R2 recusou a ligação. O Access Key ID não pode ser um endereço. Cole o Access Key ID e o Secret do token R2.';
    return { message, fields: { accessKeyId: message, secretAccessKey: message } };
  }
  return {
    message: `Falha no teste ${where}: ${err?.message || 'erro desconhecido'}.`,
    fields: {},
  };
}

/** Erro do SDK S3/R2 que significa "objeto não existe". */
export function isObjectNotFoundError(e: unknown): boolean {
  const err = e as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === 'NoSuchKey' ||
    err.Code === 'NoSuchKey' ||
    err.name === 'NotFound' ||
    err.$metadata?.httpStatusCode === 404
  );
}

function looksLikeStorageUrl(value: string) {
  const v = value.trim().toLowerCase();
  return (
    v.includes('://') ||
    v.includes('/') ||
    v.includes(' ') ||
    v.includes('.r2.') ||
    v.includes('cloudflarestorage') ||
    v.includes('r2.dev')
  );
}
