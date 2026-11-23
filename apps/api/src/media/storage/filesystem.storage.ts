import { BadRequestException } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { assertAllowedStoragePath } from '../storage-path.util';
import type { MediaConfig } from './media-config';
import type {
  ConnectionTestResult,
  ObjectStream,
  PutObjectRequest,
  StorageBackend,
  StoredObject,
} from './storage-backend';
import { fieldError, withStorageErrors } from './storage-validation';

export function defaultLocalDir() {
  const dir = process.env.MEDIA_DIR || join(process.cwd(), 'uploads');
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Pasta de escrita local/rede (restrita às raízes autorizadas). */
export function resolveWriteDir(cfg: MediaConfig) {
  if (cfg.provider === 'network' && cfg.networkPath) {
    const dir = assertAllowedStoragePath(cfg.networkPath);
    mkdirSync(dir, { recursive: true });
    return dir;
  }
  if (cfg.provider === 'local' && cfg.localPath) {
    const dir = assertAllowedStoragePath(cfg.localPath);
    mkdirSync(dir, { recursive: true });
    return dir;
  }
  return defaultLocalDir();
}

export function sanitizeRelativeDir(relativeDir?: string) {
  if (!relativeDir) return undefined;
  const parts = relativeDir
    .split('/')
    .map((p) => p.replace(/[^a-zA-Z0-9._-]/g, ''))
    .filter((p) => Boolean(p) && p !== '.' && p !== '..');
  return parts.length ? parts.join('/') : undefined;
}

export function joinUnderRoot(root: string, relativeDir: string | undefined) {
  if (!relativeDir) return root;
  return join(root, ...relativeDir.split('/'));
}

/** URL pública (proxy admin) `/api/media/files/…`. */
export function publicFilesUrl(relativeDir: string | undefined, filename: string) {
  const safeFile = filename.replace(/[^a-zA-Z0-9._-]/g, '');
  const base = sanitizeRelativeDir(relativeDir);
  const segments = base ? [...base.split('/'), safeFile] : [safeFile];
  return `/api/media/files/${segments.filter(Boolean).join('/')}`;
}

/** Segmentos sanitizados de um caminho relativo vindo do URL. */
export function splitRelativePath(relativePath: string) {
  const segments = relativePath
    .split('/')
    .map((s) => s.replace(/[^a-zA-Z0-9._-]/g, ''))
    .filter((s) => Boolean(s) && s !== '.' && s !== '..');
  const safe = segments.join('/');
  const leaf = segments[segments.length - 1] || safe;
  return { segments, safe, leaf };
}

/** Raízes vindas do ambiente: MEDIA_DIR (ou ./uploads) e MEDIA_NETWORK_PATH. */
export function envMediaRoots() {
  const roots = new Set<string>([defaultLocalDir()]);
  if (process.env.MEDIA_NETWORK_PATH) roots.add(process.env.MEDIA_NETWORK_PATH);
  return roots;
}

/** Junta a pasta local/rede de um mediaConfig às raízes, se estiver autorizada. */
export function addConfiguredRoot(roots: Set<string>, cfg: MediaConfig | null | undefined) {
  if (cfg?.provider === 'local' && cfg.localPath) addIfAllowed(roots, cfg.localPath);
  if (cfg?.provider === 'network' && cfg.networkPath) addIfAllowed(roots, cfg.networkPath);
}

/** Ignora (não serve ficheiros de) pastas configuradas fora das raízes autorizadas. */
export function addIfAllowed(roots: Set<string>, path: string) {
  try {
    roots.add(assertAllowedStoragePath(path));
  } catch {
    // Configuração antiga fora das raízes: não expor ficheiros dessa pasta.
  }
}

/** Procura `{root}/{safe}` e depois `{root}/{leaf}` em cada raiz. */
export function findInRoots(roots: Iterable<string>, safe: string, leaf: string): string | null {
  for (const root of roots) {
    const nested = join(root, safe);
    if (existsSync(nested)) return nested;
    const flat = join(root, leaf);
    if (existsSync(flat)) return flat;
  }
  return null;
}

export function findFileByLeaf(root: string, leaf: string, maxDepth: number): string | null {
  if (maxDepth < 0) return null;
  let entries: { name: string; isFile(): boolean; isDirectory(): boolean }[];
  try {
    entries = readdirSync(root, { withFileTypes: true }) as {
      name: string;
      isFile(): boolean;
      isDirectory(): boolean;
    }[];
  } catch {
    return null;
  }
  for (const entry of entries) {
    const name = String(entry.name);
    const full = join(root, name);
    if (entry.isFile() && name === leaf) return full;
    if (entry.isDirectory() && maxDepth > 0) {
      const hit = findFileByLeaf(full, leaf, maxDepth - 1);
      if (hit) return hit;
    }
  }
  return null;
}

/** Caminho no disco para um ficheiro em MEDIA_DIR / MEDIA_NETWORK_PATH (fallback: MEDIA_DIR). */
export function resolveFilePath(relativePath: string) {
  const { safe, leaf } = splitRelativePath(relativePath);
  const roots = [defaultLocalDir()];
  if (process.env.MEDIA_NETWORK_PATH) roots.push(process.env.MEDIA_NETWORK_PATH);
  return findInRoots(roots, safe, leaf) ?? join(defaultLocalDir(), safe || leaf);
}

/** Apaga o ficheiro local/rede, se existir. */
export function removeLocalFile(relativePath: string) {
  const path = resolveFilePath(relativePath);
  if (existsSync(path)) unlinkSync(path);
}

/** Grava `buffer` em `{root}/{relDir}/{filename}`. */
export function writeUnderRoot(root: string, relDir: string | undefined, filename: string, buffer: Buffer) {
  const dir = joinUnderRoot(root, relDir);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, filename), buffer);
}

/** Provedores `local` e `network` (pasta montada no contentor); também o fallback por omissão. */
export class FilesystemStorageBackend implements StorageBackend {
  constructor(private readonly cfg: MediaConfig) {}

  async put(req: PutObjectRequest): Promise<StoredObject> {
    writeUnderRoot(resolveWriteDir(this.cfg), req.relDir, req.filename, req.buffer);
    return {
      filename: req.filename,
      url: publicFilesUrl(req.relDir, req.filename),
      sourceUrl: req.sourceUrl || null,
      storageProvider: this.cfg.provider === 'network' ? 'network' : 'local',
    };
  }

  async openObject(): Promise<ObjectStream | null> {
    return null;
  }

  async openStoredFile(): Promise<ObjectStream | null> {
    return null;
  }

  testConnection(): Promise<ConnectionTestResult> {
    const cfg = this.cfg;
    return withStorageErrors(cfg.provider, async () => {
      if (cfg.provider !== 'local' && cfg.provider !== 'network') {
        throw new BadRequestException('Escolha um provedor de mídia antes de testar.');
      }
      if (cfg.provider === 'network' && !cfg.networkPath?.trim()) {
        fieldError({
          networkPath:
            'Caminho de rede está vazio. Indique a pasta já montada no servidor (ex.: /mnt/share).',
        });
      }
      if (cfg.provider === 'network' && cfg.networkAuthMode === 'credentials') {
        const fields: Record<string, string> = {};
        if (!cfg.networkUsername?.trim()) {
          fields.networkUsername =
            'Utilizador da pasta de rede está vazio. Preencha o utilizador ou mude a autenticação para Guest.';
        }
        if (!cfg.networkPassword?.trim()) {
          fields.networkPassword =
            'Senha da pasta de rede está vazia. Preencha a senha ou mude a autenticação para Guest.';
        }
        if (Object.keys(fields).length) fieldError(fields);
      }
      const dir = resolveWriteDir(cfg);
      const probe = join(dir, `.arenasport-probe-${Date.now()}.txt`);
      try {
        writeFileSync(probe, 'ok');
        const read = readFileSync(probe, 'utf8');
        unlinkSync(probe);
        if (read !== 'ok') {
          fieldError({
            [cfg.provider === 'network' ? 'networkPath' : 'localPath']:
              `A pasta ${dir} não devolveu o ficheiro de teste. Confirme o caminho e as permissões de escrita.`,
          });
        }
      } catch (e) {
        if (e instanceof BadRequestException) throw e;
        const detail = e instanceof Error ? e.message : 'sem acesso';
        const key = cfg.provider === 'network' ? 'networkPath' : 'localPath';
        fieldError({
          [key]:
            cfg.provider === 'network'
              ? `Caminho de rede inacessível (${dir}): ${detail}. No Coolify a pasta tem de estar montada no contentor.`
              : `Caminho local inacessível (${dir}): ${detail}.`,
        });
      }
      const authNote =
        cfg.provider === 'network' && cfg.networkAuthMode === 'credentials'
          ? ` Utilizador: ${cfg.networkUsername}.`
          : cfg.provider === 'network'
            ? ' Modo guest.'
            : '';
      return { ok: true as const, detail: `Pasta acessível: ${dir}.${authNote}` };
    });
  }
}
