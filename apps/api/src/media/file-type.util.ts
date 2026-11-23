import { BadRequestException } from '@nestjs/common';

/**
 * Deteção de tipo por assinatura (magic bytes). Nunca confiar no MIME
 * ou na extensão enviados pelo cliente.
 */
export type DetectedFileType = { mime: string; ext: string };

export function detectFileType(buf: Buffer): DetectedFileType | null {
  if (!buf || buf.length < 12) return null;

  if (buf[0] === 0x89 && buf.subarray(1, 4).toString('ascii') === 'PNG') {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  const head6 = buf.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return { mime: 'image/gif', ext: 'gif' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { mime: 'video/webm', ext: 'webm' };
  }
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'qt  ') return { mime: 'video/quicktime', ext: 'mov' };
    return { mime: 'video/mp4', ext: 'mp4' };
  }
  if (looksLikeSvg(buf)) {
    return { mime: 'image/svg+xml', ext: 'svg' };
  }
  return null;
}

function looksLikeSvg(buf: Buffer): boolean {
  const text = buf.subarray(0, 4096).toString('utf8').replace(/^﻿/, '').trimStart();
  if (!text.startsWith('<')) return false;
  return /<svg[\s>]/i.test(text);
}

/** Tipos aceites na biblioteca de vídeos/imagens (SVG fica de fora: risco de XSS). */
export const MEDIA_LIBRARY_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

export function assertMediaLibraryFile(buf: Buffer): DetectedFileType {
  const detected = detectFileType(buf);
  if (!detected || !MEDIA_LIBRARY_TYPES.has(detected.mime)) {
    throw new BadRequestException('Formato não suportado. Use MP4, MOV, WebM, PNG, JPEG, GIF ou WebP.');
  }
  return detected;
}

/**
 * SVG de logo: rejeita conteúdo ativo (scripts, handlers, referências externas).
 * Rejeitar em vez de "limpar" evita surpresas com parsers diferentes.
 */
export function assertSafeSvg(buf: Buffer): void {
  const text = buf.toString('utf8');
  // Prefixo de namespace opcional (`<svg:script>`) e qualquer fim de nome (`<script/>`).
  const el = (name: string) => new RegExp(String.raw`<\s*(?:[\w.-]+:)?${name}(?![\w-])`, 'i');
  const forbidden: Array<[RegExp, string]> = [
    [el('script'), 'script'],
    [el('foreignObject'), 'foreignObject'],
    [el('iframe'), 'iframe'],
    [el('embed'), 'embed'],
    [el('object'), 'object'],
    [el('animate'), 'animate'],
    [el('set'), 'set'],
    [el('handler'), 'handler'],
    [el('listener'), 'listener'],
    [/&#/, 'referência de caractere (&#…)'],
    [/\son[a-z]+\s*=/i, 'atributo de evento (on*)'],
    [/javascript\s*:/i, 'javascript:'],
    [/<!ENTITY/i, 'entidade XML'],
    [/(?:xlink:)?href\s*=\s*["']\s*(?!#)[^"']*/i, 'referência externa (href)'],
    [/@import/i, '@import'],
  ];
  for (const [re, label] of forbidden) {
    if (re.test(text)) {
      throw new BadRequestException(`SVG com conteúdo não permitido (${label}). Exporte um SVG simples ou use PNG.`);
    }
  }
}

/** Extensão segura para nomes de ficheiro gravados. */
export function safeExtension(ext: string | undefined, fallback = 'bin'): string {
  const clean = (ext || '').toLowerCase().replace(/^\./, '');
  return /^[a-z0-9]{1,5}$/.test(clean) ? clean : fallback;
}

/**
 * Headers para servir ficheiros enviados por utilizadores:
 * sem sniffing e, para SVG, CSP que impede execução de scripts mesmo se aberto direto.
 */
export function uploadedFileSecurityHeaders(contentType: string): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  if (contentType.toLowerCase().startsWith('image/svg')) {
    headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  }
  return headers;
}
