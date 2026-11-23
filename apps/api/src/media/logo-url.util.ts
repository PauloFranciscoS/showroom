/** Normaliza `logoUrl` gravado (legado ou URL remota) para `/api/media/files/{slug}/logo/…`. */
export function normalizeLogoUrl(
  logoUrl: string | null | undefined,
  slug: string | null | undefined,
): string | null {
  if (!logoUrl?.trim()) return null;
  const url = logoUrl.trim();
  const safeSlug = slug?.trim();
  if (url.startsWith('/api/media/files/')) {
    if (safeSlug && /^\/api\/media\/files\/[a-zA-Z0-9._-]+$/.test(url)) {
      const leaf = url.replace(/^\/api\/media\/files\//, '');
      return `/api/media/files/${safeSlug}/logo/${leaf}`;
    }
    return url;
  }
  if (!safeSlug) return url;
  if (/^https?:\/\//i.test(url)) {
    try {
      const leaf = decodeURIComponent(new URL(url).pathname.split('/').pop()?.split('?')[0] || '');
      if (leaf && /^[a-zA-Z0-9._-]+$/.test(leaf)) {
        return `/api/media/files/${safeSlug}/logo/${leaf}`;
      }
    } catch {
      /* ignore */
    }
    return url;
  }
  if (url.startsWith('/')) return url;
  return `/api/media/files/${safeSlug}/logo/${url.replace(/[^a-zA-Z0-9._-]/g, '')}`;
}
