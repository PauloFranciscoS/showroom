export type PlaylistItemInput = {
  kind: 'media' | 'youtube' | 'url';
  mediaAssetId?: string;
  url?: string;
  title?: string;
  durationSec?: number;
};

export type ResolvedPlaylistItem = {
  kind: 'media' | 'youtube' | 'url';
  id?: string;
  url: string;
  mimeType?: string;
  filename?: string;
  title?: string;
  durationSec: number;
  embedUrl?: string;
};

const DEFAULT_DURATION = 12;
const LIVE_DEFAULT_DURATION = 300;

export function youtubeVideoId(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (u.pathname.startsWith('/embed/') || u.pathname.startsWith('/live/')) {
        const id = u.pathname.split('/').filter(Boolean)[1];
        return id || null;
      }
      if (u.pathname.startsWith('/shorts/')) {
        const id = u.pathname.split('/').filter(Boolean)[1];
        return id || null;
      }
      return u.searchParams.get('v');
    }
    if (host === 'youtube-nocookie.com') {
      const id = u.pathname.split('/').filter(Boolean)[1];
      return id || null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function youtubeEmbedUrl(raw: string, opts?: { muted?: boolean }) {
  const id = youtubeVideoId(raw);
  if (!id) return null;
  const mute = opts?.muted === false ? '0' : '1';
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=${mute}&rel=0&modestbranding=1&iv_load_policy=3&cc_load_policy=0&disablekb=1&fs=0&playsinline=1&loop=1&playlist=${id}&controls=0&enablejsapi=1`;
}

export function isLikelyImageUrl(url: string) {
  return /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(url);
}

export function normalizePlaylistItems(items: unknown): PlaylistItemInput[] {
  if (!Array.isArray(items)) return [];
  const out: PlaylistItemInput[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const it = raw as Record<string, unknown>;
    let kind = String(it.kind || '') as PlaylistItemInput['kind'];
    const url = typeof it.url === 'string' ? it.url.trim() : undefined;
    const mediaAssetId =
      typeof it.mediaAssetId === 'string' ? it.mediaAssetId : undefined;
    if (!kind && mediaAssetId) kind = 'media';
    if (!kind && url && youtubeVideoId(url)) kind = 'youtube';
    if (!kind && url) kind = 'url';
    if (kind !== 'media' && kind !== 'youtube' && kind !== 'url') continue;
    if (kind === 'media' && !mediaAssetId) continue;
    if ((kind === 'youtube' || kind === 'url') && !url) continue;
    const durationSec =
      typeof it.durationSec === 'number' && it.durationSec > 0
        ? Math.min(Math.floor(it.durationSec), 86_400)
        : undefined;
    out.push({
      kind,
      mediaAssetId,
      url,
      title: typeof it.title === 'string' ? it.title.trim() : undefined,
      durationSec,
    });
  }
  return out;
}

export function defaultDuration(item: PlaylistItemInput) {
  if (item.durationSec && item.durationSec > 0) return item.durationSec;
  if (item.kind === 'youtube' && item.url && /\/live\/|live_stream|is_live=1/i.test(item.url)) {
    return LIVE_DEFAULT_DURATION;
  }
  if (item.kind === 'youtube') return 30;
  return DEFAULT_DURATION;
}
