/** Modo divulgação (lobby): playlist de mídia, mensagem rotativa e áudio. */
import { els, showLobby } from './dom.js';
import { BRAND_NAME, PRODUCT_NAME } from './config.js';
import {
  assignFrame,
  hideLobbyAudioHint,
  mediaUrl,
  startVideo,
  youtubeEmbedWithAudio,
} from './media.js';
import { tickerDurationSec } from './ticker.js';

/** @type {import('./state.js').MediaItem[]} */
let lobbyPlaylist = [];
let lobbyIndex = 0;
/** @type {ReturnType<typeof setTimeout>|null} */
let lobbyRotateTimer = null;
let lobbySig = '';
let lobbyLicenseBlocked = false;
/** @type {string[]} */
let lobbyTickerParts = [];
let lobbyTickerIndex = 0;
/** @type {ReturnType<typeof setTimeout>|null} */
let lobbyTickerTimer = null;

/** Esquece a playlist atual (usado ao revogar a sessão local). */
export function resetLobbyState() {
  lobbySig = '';
  lobbyPlaylist = [];
}

function unlockLobbyAudio() {
  hideLobbyAudioHint();
  if (els.lobbyVideo) {
    els.lobbyVideo.muted = false;
    els.lobbyVideo.volume = 1;
    els.lobbyVideo.play().catch(() => {});
  }
  if (els.lobbyYoutube && !els.lobbyYoutube.classList.contains('hidden')) {
    const src = els.lobbyYoutube.getAttribute('src');
    if (src) assignFrame(els.lobbyYoutube, youtubeEmbedWithAudio(src));
  }
}

function hideLobbyMedia() {
  els.lobbyVideo?.pause();
  els.lobbyVideo?.classList.add('hidden');
  els.lobbyImage?.classList.add('hidden');
  if (els.lobbyYoutube) {
    els.lobbyYoutube.classList.add('hidden');
    els.lobbyYoutube.removeAttribute('src');
  }
}

/** @param {import('./state.js').MediaItem} [item] */
function showLobbyItem(item) {
  if (lobbyLicenseBlocked) {
    if (els.blockedBrand) els.blockedBrand.textContent = BRAND_NAME || PRODUCT_NAME;
    els.lobbyBlocked?.classList.remove('hidden');
    els.lobbyEmpty?.classList.add('hidden');
    hideLobbyMedia();
    return;
  }
  els.lobbyBlocked?.classList.add('hidden');
  if (!item) {
    els.lobbyEmpty?.classList.remove('hidden');
    hideLobbyMedia();
    return;
  }
  els.lobbyEmpty?.classList.add('hidden');
  const kind = item.kind || (String(item.mimeType || '').startsWith('video/') ? 'media' : 'media');

  if (kind === 'youtube' || item.mimeType === 'video/youtube') {
    els.lobbyVideo?.pause();
    els.lobbyVideo?.classList.add('hidden');
    els.lobbyImage?.classList.add('hidden');
    const embed = youtubeEmbedWithAudio(item.embedUrl || item.url);
    assignFrame(els.lobbyYoutube, embed);
    hideLobbyAudioHint();
    return;
  }

  if (els.lobbyYoutube) {
    els.lobbyYoutube.classList.add('hidden');
    els.lobbyYoutube.removeAttribute('src');
  }

  const url = mediaUrl(item.url);
  const isVideo =
    kind === 'url'
      ? !(item.mimeType || '').startsWith('image/')
      : (item.mimeType || '').startsWith('video/');

  const frame = els.lobbyImage?.parentElement;
  if (isVideo) {
    els.lobbyImage?.classList.add('hidden');
    els.lobbyVideo?.classList.remove('hidden');
    frame?.style.removeProperty('--lobby-blur');
    startVideo(els.lobbyVideo, url, undefined, { muted: false });
  } else {
    els.lobbyVideo?.pause();
    els.lobbyVideo?.classList.add('hidden');
    els.lobbyImage?.classList.remove('hidden');
    if (els.lobbyImage) els.lobbyImage.src = url;
    if (frame && url) frame.style.setProperty('--lobby-blur', `url("${url.replaceAll('"', '')}")`);
  }
}

function scheduleLobbyRotate() {
  if (lobbyRotateTimer) {
    clearTimeout(lobbyRotateTimer);
    lobbyRotateTimer = null;
  }
  if (lobbyPlaylist.length <= 1) return;
  const current = lobbyPlaylist[lobbyIndex];
  const ms = Math.max(3000, Number(current?.durationSec || 12) * 1000);
  lobbyRotateTimer = setTimeout(() => {
    lobbyIndex = (lobbyIndex + 1) % lobbyPlaylist.length;
    showLobbyItem(lobbyPlaylist[lobbyIndex]);
    scheduleLobbyRotate();
  }, ms);
}

/** @param {import('./state.js').LobbyState} state */
function lobbyStateSig(state) {
  const items = (state?.playlist || [])
    .map((item) => `${item.kind}:${item.embedUrl || item.url}:${item.durationSec}`)
    .join('|');
  return `${state?.name || ''}\n${state?.licenseBlocked ? 'blocked' : 'active'}\n${items}`;
}

/** @param {string} [message] */
function splitLobbyLines(message) {
  return String(message || '')
    .split(/\n|\s{2,}|\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function showLobbyTickerPart(text) {
  if (!els.lobbyTickerTrack) return;
  els.lobbyTickerTrack.classList.remove('marquee-run');
  els.lobbyTickerTrack.textContent = text || '';
  const durationSec = tickerDurationSec(text || '');
  els.lobbyTickerTrack.style.setProperty('--marquee-duration', `${durationSec}s`);
  void els.lobbyTickerTrack.offsetWidth;
  els.lobbyTickerTrack.classList.add('marquee-run');
  return durationSec;
}

function scheduleLobbyTicker() {
  if (lobbyTickerTimer) {
    clearTimeout(lobbyTickerTimer);
    lobbyTickerTimer = null;
  }
  if (lobbyTickerParts.length <= 1) return;
  const ms = tickerDurationSec(lobbyTickerParts[lobbyTickerIndex] || '') * 1000;
  lobbyTickerTimer = setTimeout(() => {
    lobbyTickerIndex = (lobbyTickerIndex + 1) % lobbyTickerParts.length;
    showLobbyTickerPart(lobbyTickerParts[lobbyTickerIndex]);
    scheduleLobbyTicker();
  }, ms);
}

/** @param {string} [message] */
function renderLobbyMessage(message) {
  const parts = splitLobbyLines(message);
  if (!parts.length) {
    els.lobbyMessage?.classList.add('hidden');
    if (lobbyTickerTimer) {
      clearTimeout(lobbyTickerTimer);
      lobbyTickerTimer = null;
    }
    lobbyTickerParts = [];
    return;
  }
  const same =
    parts.length === lobbyTickerParts.length && parts.every((p, i) => p === lobbyTickerParts[i]);
  els.lobbyMessage?.classList.remove('hidden');
  if (same) return;
  lobbyTickerParts = parts;
  lobbyTickerIndex = 0;
  showLobbyTickerPart(parts[0]);
  scheduleLobbyTicker();
}

/**
 * Aplica o estado de divulgação; só reinicia a playlist se ela mudou.
 * @param {import('./state.js').LobbyState} [state]
 */
export function applyLobbyState(state) {
  if (!state) return;
  showLobby();
  lobbyLicenseBlocked = Boolean(state.licenseBlocked);
  if (els.lobbyName) els.lobbyName.textContent = state.name || 'Divulgação';
  renderLobbyMessage(state.message);
  const sig = lobbyStateSig(state);
  if (sig === lobbySig) return;
  lobbySig = sig;
  lobbyPlaylist = Array.isArray(state.playlist) ? state.playlist : [];
  lobbyIndex = 0;
  showLobbyItem(lobbyPlaylist[0]);
  scheduleLobbyRotate();
}

/** Clique na dica, toque ou tecla de controle remoto desbloqueiam o áudio (autoplay com som). */
export function initDisplayAudioUi() {
  els.lobbyAudioHint?.addEventListener('click', () => unlockLobbyAudio());
  window.addEventListener('keydown', () => {
    unlockLobbyAudio();
  });
  window.addEventListener('click', () => {
    unlockLobbyAudio();
  });
}
