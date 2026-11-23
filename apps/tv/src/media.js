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
export function youtubeEmbedWithAudio(embed) {
  if (!embed) return embed;
  return embed.replace(/([?&])mute=1\b/, '$1mute=0').replace(/\bmute=1&/g, 'mute=0&');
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
