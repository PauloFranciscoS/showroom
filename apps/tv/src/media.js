/** Utilitários de mídia partilhados entre quadra e divulgação. */
import { API_URL } from './config.js';
import { els } from './dom.js';

/**
 * @param {string} [path]
 * @returns {string} URL absoluta (caminhos relativos apontam para a API).
 */
export function mediaUrl(path) {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  return `${API_URL}${path}`;
}

/**
 * Mostra um iframe e só troca o src se mudou (evita reiniciar o vídeo).
 * @param {HTMLIFrameElement|null} frame
 * @param {string} embed
 */
export function assignFrame(frame, embed) {
  if (!frame || !embed) return;
  frame.classList.remove('hidden');
  if (frame.getAttribute('src') !== embed) frame.setAttribute('src', embed);
}

/**
 * @param {string} embed
 * @returns {string} embed do YouTube com `mute=0`.
 */
export function youtubePlaybackEmbed(embed, opts = {}) {
  if (!embed) return embed;
  let url;
  try {
    url = new URL(embed, 'https://www.youtube-nocookie.com');
  } catch {
    return embed;
  }
  const muted = Boolean(opts.muted);
  const loop = Boolean(opts.loop);
  url.searchParams.set('autoplay', '1');
  url.searchParams.set('mute', muted ? '1' : '0');
  url.searchParams.set('playsinline', '1');
  url.searchParams.set('rel', '0');
  url.searchParams.set('controls', '0');
  url.searchParams.set('modestbranding', '1');
  url.searchParams.set('iv_load_policy', '3');
  url.searchParams.set('cc_load_policy', '0');
  url.searchParams.set('disablekb', '1');
  url.searchParams.set('fs', '0');
  url.searchParams.set('enablejsapi', '1');
  if (typeof location !== 'undefined' && location.origin && location.origin !== 'null') {
    url.searchParams.set('origin', location.origin);
  }
  const id = url.pathname.split('/').filter(Boolean).pop();
  if (loop && id) {
    url.searchParams.set('loop', '1');
    url.searchParams.set('playlist', id);
  } else {
    url.searchParams.delete('loop');
    url.searchParams.delete('playlist');
  }
  return url.toString();
}

export function youtubeEmbedWithAudio(embed) {
  return youtubePlaybackEmbed(embed, { muted: false, loop: true });
}

export function bindYoutubePlayer(frame, handlers) {
  if (!frame) return () => {};
  let ended = false;
  let durationSent = false;
  const command = (func, args = []) => {
    frame.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*',
    );
  };
  const finish = () => {
    if (ended) return;
    ended = true;
    handlers.onEnded?.();
  };
  const handshake = () => {
    frame.contentWindow?.postMessage(
      JSON.stringify({
        event: 'listening',
        id: frame.id || 'lobby-youtube',
        channel: 'widget',
      }),
      '*',
    );
    command('addEventListener', ['onStateChange']);
    command('playVideo');
  };
  frame.addEventListener('load', handshake);
  const onMsg = (ev) => {
    if (!String(ev.origin || '').includes('youtube')) return;
    let data = ev.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    if (!data || typeof data !== 'object') return;
    if (data.event === 'onReady') command('playVideo');
    const info = data.info;
    if (data.event === 'onStateChange' && Number(info) === 0) finish();
    if (data.event === 'infoDelivery' && info && typeof info === 'object') {
      if (info.playerState === 0) finish();
      if (
        !durationSent &&
        typeof info.duration === 'number' &&
        info.duration > 1
      ) {
        durationSent = true;
        handlers.onDuration?.(info.duration);
      }
    }
  };
  window.addEventListener('message', onMsg);
  return () => {
    frame.removeEventListener('load', handshake);
    window.removeEventListener('message', onMsg);
  };
}

export function hideLobbyAudioHint() {
  els.lobbyAudioHint?.classList.add('hidden');
}

export function showLobbyAudioHint() {
  els.lobbyAudioHint?.classList.remove('hidden');
}

/**
 * Inicia reprodução de um <video>. Com `muted: false` tenta áudio; se o autoplay
 * com som for bloqueado, cai para mudo e mostra a dica de áudio do lobby.
 * @param {HTMLVideoElement|null} video
 * @param {string} url
 * @param {() => void} [onFail]
 * @param {{muted?: boolean}} [opts]
 */
export function startVideo(video, url, onFail, opts = {}) {
  if (!video || !url) return;
  const wantAudio = opts.muted === false;
  video.muted = !wantAudio;
  video.volume = wantAudio ? 1 : 0;
  video.playsInline = true;
  video.autoplay = true;
  const play = () => {
    video
      .play()
      .then(() => {
        if (wantAudio) hideLobbyAudioHint();
      })
      .catch(() => {
        if (!wantAudio) return;
        video.muted = true;
        video.play().catch(() => {});
        showLobbyAudioHint();
      });
  };
  video.onerror = () => {
    if (onFail) onFail();
  };
  const same = video.getAttribute('src') === url;
  if (!same) video.setAttribute('src', url);
  if (same && !video.paused && video.readyState >= 2) return;
  if (video.readyState >= 2) play();
  else video.addEventListener('canplay', play, { once: true });
}
