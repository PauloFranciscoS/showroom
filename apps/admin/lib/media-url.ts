/** URL para `<img src>` (same-origin `/api/…` via proxy Next ou URL pública). */
export function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  let path = url.trim();
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  path = path.replace(/^\/api\/api\//, '/api/');
  if (!path.startsWith('/')) path = `/${path}`;
  return path;
}
