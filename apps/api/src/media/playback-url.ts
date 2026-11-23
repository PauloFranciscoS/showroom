/** Config mínima para localizar o objeto no R2/S3. */
export type PlaybackConfig = {
  provider?: string;
  cloudflare?: { publicBaseUrl?: string; bucket?: string };
  s3?: { publicBaseUrl?: string; bucket?: string };
};

/** Chave do objeto a partir do URL gravado (endpoint privado ou URL pública). */
export function storageObjectKey(
  url: string,
  cfg: PlaybackConfig | null | undefined,
): { bucket: string | null; key: string } | null {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    if (!parts.length) return null;
    const bucket = cfg?.cloudflare?.bucket || cfg?.s3?.bucket || null;
    if (/r2\.dev/i.test(u.hostname)) {
      return { bucket, key: decodeURIComponent(parts.join('/')) };
    }
    if (/cloudflarestorage\.com|amazonaws\.com/i.test(u.hostname)) {
      if (bucket && parts[0] === bucket) {
        return { bucket, key: decodeURIComponent(parts.slice(1).join('/')) };
      }
      if (bucket) return { bucket, key: decodeURIComponent(parts.join('/')) };
      if (parts.length > 1) {
        return { bucket: parts[0], key: decodeURIComponent(parts.slice(1).join('/')) };
      }
    }
    return { bucket, key: decodeURIComponent(parts.join('/')) };
  } catch {
    return null;
  }
}

/**
 * URL que a TV consegue reproduzir.
 * Endpoint S3/R2 privado e links do Drive passam pelo proxy da API
 * (as credenciais do estabelecimento). URL pública https fica como está.
 */
export function playableAssetUrl(
  asset: { id: string; url: string | null },
  _cfg: PlaybackConfig | null | undefined,
): string {
  const url = (asset.url || '').trim();
  if (!url) return `/api/media/playback/${asset.id}`;
  if (url.startsWith('/')) return url;
  if (
    /^https:\/\//i.test(url) &&
    !/cloudflarestorage\.com|amazonaws\.com|r2\.dev|drive\.google\.com|docs\.google\.com/i.test(url)
  ) {
    return url;
  }
  return `/api/media/playback/${asset.id}`;
}
