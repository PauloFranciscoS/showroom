import { BadRequestException } from '@nestjs/common';
import { existsSync, realpathSync } from 'fs';
import { isAbsolute, relative, resolve } from 'path';

/**
 * Pastas de armazenamento configuráveis no admin (local / rede) só podem
 * ficar dentro de raízes autorizadas — senão um admin escreveria em qualquer
 * diretório do servidor (código da API, /etc…).
 *
 * Raízes: MEDIA_DIR, MEDIA_NETWORK_PATH, /mnt, /media e MEDIA_ALLOWED_ROOTS (separadas por vírgula).
 */
export function allowedStorageRoots(env: NodeJS.ProcessEnv = process.env): string[] {
  const roots = [
    env.MEDIA_DIR || './uploads',
    env.MEDIA_NETWORK_PATH,
    '/mnt',
    '/media',
    ...(env.MEDIA_ALLOWED_ROOTS || '').split(','),
  ];
  return roots.map((r) => r?.trim()).filter((r): r is string => !!r).map((r) => resolve(r));
}

export function isInsideRoot(target: string, root: string): boolean {
  const rel = relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

export function assertAllowedStoragePath(raw: string, env: NodeJS.ProcessEnv = process.env): string {
  const value = raw.trim();
  // Caminhos UNC (\servidor\partilha) — partilhas de rede no Windows.
  if (process.platform === 'win32' && value.startsWith('\\')) return value;
  // realpath: um symlink dentro da raiz não pode apontar para fora dela.
  const target = realIfExists(resolve(value));
  if (allowedStorageRoots(env).map(realIfExists).some((root) => isInsideRoot(target, root))) return target;
  throw new BadRequestException(
    'Pasta de armazenamento fora das raízes autorizadas (MEDIA_DIR, MEDIA_NETWORK_PATH, /mnt, /media ou MEDIA_ALLOWED_ROOTS).',
  );
}

function realIfExists(p: string): string {
  try {
    return existsSync(p) ? realpathSync(p) : p;
  } catch {
    return p;
  }
}
