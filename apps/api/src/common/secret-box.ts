import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'crypto';
import { EnvValidationError, isProduction, jwtSecret } from '../config/env';

/**
 * Cifra de segredos guardados nas colunas JSON do Establishment
 * (senha SMTP, chaves OpenWA/S3/R2, tokens Google Drive…).
 *
 * Formato: `enc:v1:<iv>:<tag>:<ciphertext>` (base64url, AES-256-GCM).
 * Valores sem prefixo são legado em texto puro: lidos como estão e
 * re-cifrados no próximo `sealConfig` (ver SecretsMigrationService).
 *
 * Chave: DATA_ENCRYPTION_KEY (obrigatória em produção, 32+ caracteres).
 * Em desenvolvimento, derivada de JWT_SECRET para não exigir mais uma variável.
 */
const PREFIX = 'enc:v1:';

let cachedKey: { source: string; key: Buffer } | null = null;

export function dataKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const explicit = env.DATA_ENCRYPTION_KEY?.trim();
  if (!explicit && isProduction(env)) {
    throw new EnvValidationError('DATA_ENCRYPTION_KEY não definido (32+ caracteres)');
  }
  if (explicit && explicit.length < 32) {
    throw new EnvValidationError('DATA_ENCRYPTION_KEY deve ter pelo menos 32 caracteres');
  }
  const source = explicit ? `explicit:${explicit}` : `jwt:${jwtSecret(env)}`;
  if (cachedKey?.source === source) return cachedKey.key;
  const key = explicit
    ? createHash('sha256').update(explicit).digest()
    : Buffer.from(hkdfSync('sha256', jwtSecret(env), 'arenasport', 'data-encryption-dev', 32));
  cachedKey = { source, key };
  return key;
}

export function isEncrypted(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptSecret(plain: string, key = dataKey()): string {
  if (!plain || isEncrypted(plain)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ct.toString('base64url')}`;
}

export function decryptSecret(value: string, key = dataKey()): string {
  if (!isEncrypted(value)) return value;
  const [ivB64, tagB64, ctB64] = value.slice(PREFIX.length).split(':');
  if (!ivB64 || !tagB64 || ctB64 === undefined) throw new Error('Segredo cifrado mal formado');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]).toString('utf8');
}

/** Caminhos (a.b) dos campos secretos em cada coluna JSON. */
export const SECRET_PATHS = {
  emailConfig: ['password'],
  whatsappConfig: ['apiKey'],
  mediaConfig: [
    'networkPassword',
    's3.secretAccessKey',
    'gdrive.refreshToken',
    'gdrive.accessToken',
    'gdrive.clientSecret',
    'cloudflare.secretAccessKey',
  ],
} as const;

export type SecretConfigKind = keyof typeof SECRET_PATHS;

function mapSecrets<T>(kind: SecretConfigKind, cfg: T, fn: (v: string) => string): T {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return cfg;
  const out = structuredClone(cfg) as Record<string, unknown>;
  for (const path of SECRET_PATHS[kind]) {
    const parts = path.split('.');
    let node: Record<string, unknown> | undefined = out;
    for (let i = 0; i < parts.length - 1 && node; i++) {
      const next: unknown = node[parts[i]];
      node = next && typeof next === 'object' ? (next as Record<string, unknown>) : undefined;
    }
    const leaf = parts[parts.length - 1];
    if (node && typeof node[leaf] === 'string' && node[leaf]) {
      node[leaf] = fn(node[leaf] as string);
    }
  }
  return out as T;
}

/** Antes de gravar: cifra os campos secretos (idempotente). */
export function sealConfig<T>(kind: SecretConfigKind, cfg: T): T {
  return mapSecrets(kind, cfg, (v) => encryptSecret(v));
}

/**
 * Depois de ler: decifra os campos secretos (texto puro legado passa direto).
 * Se a chave mudou e não for possível decifrar, o campo fica vazio (e é registado)
 * em vez de derrubar a TV/agenda — o admin volta a colar a credencial.
 */
export function openConfig<T>(kind: SecretConfigKind, cfg: T): T {
  return mapSecrets(kind, cfg, (v) => {
    try {
      return decryptSecret(v);
    } catch {
      // eslint-disable-next-line no-console
      console.error(`[secret-box] não foi possível decifrar um segredo de ${kind} (DATA_ENCRYPTION_KEY mudou?)`);
      return '';
    }
  });
}

/** true se algum campo secreto ainda está em texto puro. */
export function hasPlainSecrets(kind: SecretConfigKind, cfg: unknown): boolean {
  let plain = false;
  mapSecrets(kind, cfg, (v) => {
    if (!isEncrypted(v)) plain = true;
    return v;
  });
  return plain;
}

// --- API key de integração (X-Api-Key) --------------------------------------

const API_KEY_PREFIX = 'h1:';

/** Guardado na coluna `apiKey`: `h1:<sha256>:<últimos 8>` (o sufixo serve só de pré-visualização). */
export function hashApiKey(plain: string): string {
  const digest = createHash('sha256').update(plain).digest('hex');
  return `${API_KEY_PREFIX}${digest}:${plain.slice(-8)}`;
}

export function apiKeyLookupPrefix(plain: string): string {
  return `${API_KEY_PREFIX}${createHash('sha256').update(plain).digest('hex')}:`;
}

export function isHashedApiKey(stored: string | null | undefined): boolean {
  return typeof stored === 'string' && stored.startsWith(API_KEY_PREFIX);
}

export function apiKeyPreview(stored: string | null | undefined): string | null {
  if (!stored) return null;
  if (isHashedApiKey(stored)) return `…${stored.split(':')[2] || ''}`;
  return `…${stored.slice(-8)}`;
}
