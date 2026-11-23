/**
 * Validação central de variáveis de ambiente sensíveis.
 * Falha no boot em vez de cair em valores padrão inseguros.
 */

/** Valores públicos (repositório / exemplos) que nunca podem ser usados em produção. */
const KNOWN_WEAK_SECRETS = new Set([
  'dev-jwt-secret',
  'dev-refresh-secret',
  'change-me-in-production-arenasport-jwt',
  'change-me-in-production-arenasport-refresh',
]);

export const MIN_SECRET_LENGTH = 32;

export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'production';
}

/** Vertical do produto para esta instância. `signage` = só sinalização (sem quadras/placar). */
export type ProductMode = 'arena' | 'signage';

/** Lê PRODUCT_MODE; qualquer valor diferente de `signage` cai em `arena` (compatível com instâncias antigas). */
export function productMode(env: NodeJS.ProcessEnv = process.env): ProductMode {
  return env.PRODUCT_MODE?.trim().toLowerCase() === 'signage' ? 'signage' : 'arena';
}

export class EnvValidationError extends Error {
  constructor(message: string) {
    super(`[env] ${message}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Lê um segredo obrigatório. Em produção exige comprimento mínimo e rejeita
 * valores conhecidos (exemplos do repositório).
 */
export function requireSecret(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new EnvValidationError(`${name} não definido`);
  }
  if (isProduction(env)) {
    if (value.length < MIN_SECRET_LENGTH) {
      throw new EnvValidationError(`${name} deve ter pelo menos ${MIN_SECRET_LENGTH} caracteres em produção`);
    }
    if (KNOWN_WEAK_SECRETS.has(value)) {
      throw new EnvValidationError(`${name} usa um valor de exemplo público; gere um segredo novo`);
    }
  }
  return value;
}

export function jwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  return requireSecret('JWT_SECRET', env);
}

export function jwtRefreshSecret(env: NodeJS.ProcessEnv = process.env): string {
  return requireSecret('JWT_REFRESH_SECRET', env);
}

export function corsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.CORS_ORIGIN?.trim();
  if (!raw) {
    if (isProduction(env)) throw new EnvValidationError('CORS_ORIGIN não definido');
    return ['http://localhost:3000', 'http://localhost:3002', 'http://localhost:3003'];
  }
  const list = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (list.includes('*')) {
    throw new EnvValidationError('CORS_ORIGIN não pode conter "*"');
  }
  return list;
}

/** Valida tudo de uma vez no arranque (mensagens agregadas). */
export function assertEnv(env: NodeJS.ProcessEnv = process.env): void {
  const errors: string[] = [];
  const check = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  };
  check(() => jwtSecret(env));
  // Reservado para refresh futuro: valida só se definido.
  if (env.JWT_REFRESH_SECRET) check(() => jwtRefreshSecret(env));
  check(() => corsOrigins(env));
  check(() => {
    const key = env.DATA_ENCRYPTION_KEY?.trim();
    if (!key && isProduction(env)) throw new EnvValidationError('DATA_ENCRYPTION_KEY não definido (32+ caracteres)');
    if (key && key.length < 32) throw new EnvValidationError('DATA_ENCRYPTION_KEY deve ter pelo menos 32 caracteres');
  });
  check(() => {
    if (env.JWT_SECRET && env.JWT_SECRET === env.JWT_REFRESH_SECRET) {
      throw new EnvValidationError('JWT_SECRET e JWT_REFRESH_SECRET devem ser diferentes');
    }
  });
  if (errors.length) {
    throw new EnvValidationError(`configuração inválida:\n - ${errors.join('\n - ')}`);
  }
}
