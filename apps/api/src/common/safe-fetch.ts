import { BadRequestException } from '@nestjs/common';
import { lookup as dnsLookup, type LookupAddress } from 'dns';
import { request as httpRequest, type IncomingMessage } from 'http';
import { request as httpsRequest } from 'https';
import { BlockList, isIP, type LookupFunction } from 'net';

/**
 * Download de URLs fornecidas por utilizadores sem SSRF:
 * - só http/https, sem credenciais no URL, portas 80/443/8080/8443
 * - o IP é validado no próprio `lookup` da ligação (fecha DNS rebinding)
 * - redirects seguidos manualmente e revalidados
 * - limite de bytes aplicado em streaming
 */

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

/**
 * Redes não públicas. IPv6 cobre também formas que embutem IPv4
 * (mapeado ::ffff:0:0/96, compatível ::/96, NAT64, 6to4, Teredo).
 */
// Listas separadas: no BlockList do Node uma regra IPv6 ::ffff:0:0/96 também casa todos os IPv4.
const BLOCKED_V4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) {
  BLOCKED_V4.addSubnet(net, prefix, 'ipv4');
}
const BLOCKED_V6 = new BlockList();
for (const [net, prefix] of [
  ['::', 128], ['::1', 128], ['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64],
  ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10],
  ['fec0::', 10], ['ff00::', 8],
] as const) {
  BLOCKED_V6.addSubnet(net, prefix, 'ipv6');
}

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return BLOCKED_V4.check(address, 'ipv4');
  if (family === 6) return BLOCKED_V6.check(address, 'ipv6');
  return true;
}

export function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BadRequestException('URL inválida');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BadRequestException('Só http/https');
  }
  if (url.username || url.password) {
    throw new BadRequestException('URL com credenciais não é permitida');
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new BadRequestException('Porta não permitida');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && isBlockedAddress(host)) {
    throw new BadRequestException('Endereço interno não permitido');
  }
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) {
    throw new BadRequestException('Endereço interno não permitido');
  }
  return url;
}

const guardedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    const list = (Array.isArray(addresses) ? addresses : [addresses]) as LookupAddress[];
    const bad = list.find((a) => isBlockedAddress(a.address));
    if (!list.length || bad) {
      const e = new Error(`Endereço interno não permitido (${hostname})`) as NodeJS.ErrnoException;
      e.code = 'EBLOCKEDADDR';
      return callback(e, '', 4);
    }
    if ((options as { all?: boolean }).all) {
      return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    }
    return callback(null, list[0].address, list[0].family);
  });
};

export type SafeFetchResult = {
  status: number;
  contentType: string;
  body: Buffer;
  finalUrl: string;
};

export type SafeFetchOptions = {
  maxBytes: number;
  timeoutMs?: number;
  maxRedirects?: number;
  headers?: Record<string, string>;
};

export async function safeFetch(rawUrl: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  const totalMs = opts.timeoutMs ?? 60_000;
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BadRequestException('Tempo limite excedido')), totalMs);
  });
  try {
    return await Promise.race([safeFetchInner(rawUrl, opts), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function safeFetchInner(rawUrl: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  const maxRedirects = opts.maxRedirects ?? 3;
  let current = assertPublicHttpUrl(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await requestOnce(current, opts);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.resume();
      current = assertPublicHttpUrl(new URL(res.headers.location, current).toString());
      continue;
    }
    const body = await readCapped(res, opts.maxBytes);
    return {
      status,
      contentType: String(res.headers['content-type'] || 'application/octet-stream'),
      body,
      finalUrl: current.toString(),
    };
  }
  throw new BadRequestException('Demasiados redirecionamentos');
}

function requestOnce(url: URL, opts: SafeFetchOptions): Promise<IncomingMessage> {
  const doRequest = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = doRequest(
      url,
      {
        method: 'GET',
        lookup: guardedLookup,
        headers: { 'User-Agent': 'ArenaSport/1.0', ...(opts.headers || {}) },
        timeout: opts.timeoutMs ?? 60_000,
      },
      resolve,
    );
    req.on('timeout', () => req.destroy(new Error('Tempo limite excedido')));
    req.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EBLOCKEDADDR') reject(new BadRequestException('Endereço interno não permitido'));
      else reject(new BadRequestException(`Falha ao descarregar: ${err.message}`));
    });
    req.end();
  });
}

function readCapped(res: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers['content-length'] || 0);
  if (declared > maxBytes) {
    res.destroy();
    return Promise.reject(new BadRequestException('Ficheiro demasiado grande'));
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    res.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        res.destroy();
        reject(new BadRequestException('Ficheiro demasiado grande'));
        return;
      }
      chunks.push(chunk);
    });
    res.on('end', () => resolve(Buffer.concat(chunks)));
    res.on('error', (e) => reject(new BadRequestException(`Falha ao descarregar: ${e.message}`)));
  });
}
