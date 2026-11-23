import { BadRequestException } from '@nestjs/common';

export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_MAX_WIDTH = 512;
export const LOGO_MAX_HEIGHT = 512;
export const LOGO_MAX_SVG_BYTES = 256 * 1024;

const ALLOWED = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

export function assertLogoUpload(file: {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}) {
  if (!file?.buffer?.length) throw new BadRequestException('Ficheiro em falta');
  const mimeType = (file.mimetype || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED.has(mimeType)) {
    throw new BadRequestException('Logo: use PNG, JPEG, WebP ou SVG.');
  }
  if (mimeType === 'image/svg+xml') {
    if (file.buffer.length > LOGO_MAX_SVG_BYTES) {
      throw new BadRequestException(
        `SVG demasiado grande (máx. ${Math.round(LOGO_MAX_SVG_BYTES / 1024)} KB).`,
      );
    }
    return;
  }
  if (file.buffer.length > LOGO_MAX_BYTES) {
    throw new BadRequestException(
      `Logo demasiado grande (máx. ${Math.round(LOGO_MAX_BYTES / 1024)} KB). Reduza ou comprima a imagem.`,
    );
  }
  const dims = readRasterDimensions(file.buffer, mimeType);
  if (dims && (dims.w > LOGO_MAX_WIDTH || dims.h > LOGO_MAX_HEIGHT)) {
    throw new BadRequestException(
      `Logo demasiado grande em pixels (máx. ${LOGO_MAX_WIDTH}×${LOGO_MAX_HEIGHT}). Redimensione antes de enviar.`,
    );
  }
}

function readRasterDimensions(
  buf: Buffer,
  mimeType: string,
): { w: number; h: number } | null {
  if (mimeType === 'image/png' && buf.length >= 24) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (mimeType === 'image/jpeg') {
    return jpegDimensions(buf);
  }
  if (mimeType === 'image/webp' && buf.length >= 30) {
    const tag = buf.subarray(12, 16).toString('ascii');
    if (tag === 'VP8 ') {
      return {
        w: buf.readUInt16LE(26) & 0x3fff,
        h: buf.readUInt16LE(28) & 0x3fff,
      };
    }
    if (tag === 'VP8L' && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (tag === 'VP8X' && buf.length >= 30) {
      return {
        w: 1 + buf.readUIntLE(24, 3),
        h: 1 + buf.readUIntLE(27, 3),
      };
    }
  }
  return null;
}

function jpegDimensions(buf: Buffer): { w: number; h: number } | null {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      const h = buf.readUInt16BE(i + 5);
      const w = buf.readUInt16BE(i + 7);
      return { w, h };
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) break;
    i += 2 + len;
  }
  return null;
}

export function contentTypeForFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return 'application/octet-stream';
}
