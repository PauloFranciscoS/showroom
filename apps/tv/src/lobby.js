/** Modo divulgação (lobby): playlist de mídia, mensagem rotativa e áudio. */
import { els, showLobby } from './dom.js';
import { BRAND_NAME, PRODUCT_NAME } from './config.js';
import {
  assignFrame,
  hideLobbyAudioHint,
  bindYoutubePlayer,
  mediaUrl,
  startVideo,
  youtubePlaybackEmbed,
} from './media.js';
import { tickerDurationSec } from './ticker.js';

/** @type {import('./state.js').MediaItem[]} */
let lobbyPlaylist = [];
let lobbyIndex = 0;
/** @type {ReturnType<typeof setTimeout>|null} */
let lobbyRotateTimer = null;
let lobbyPlaybackGen = 0;
let unbindYoutube = null;
let detachLobbyVideo = null;
let lobbySig = '';
let lobbyLicenseBlocked = false;
let lobbyAudioUnlocked = false;
let lobbyWithAudio = true;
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
  lobbyAudioUnlocked = true;
  hideLobbyAudioHint();
  if (els.lobbyVideo) {
    els.lobbyVideo.muted = false;
    els.lobbyVideo.volume = 1;
    els.lobbyVideo.play().catch(() => {});
  }
  if (els.lobbyYoutube && !els.lobbyYoutube.classList.contains('hidden')) {
    const src = els.lobbyYoutube.getAttribute('src');
    if (src) {
      assignFrame(
        els.lobbyYoutube,
        youtubePlaybackEmbed(src, { muted: false, loop: lobbyPlaylist.length <= 1 }),
      );
    }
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

function clearLobbyRotate() {
  if (lobbyRotateTimer) {
    clearTimeout(lobbyRotateTimer);
    lobbyRotateTimer = null;
  }
}

function isStillImage(item) {
  const kind = item?.kind || 'media';
  if (kind === 'youtube' || item?.mimeType === 'video/youtube') return false;
  if ((item?.mimeType || '').startsWith('video/')) return false;
  if (kind === 'url') {
    return (
      (item?.mimeType || '').startsWith('image/') ||
      /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(item?.url || '')
    );
  }
  return true;
}

function advanceLobby() {
  if (lobbyPlaylist.length <= 1) return;
  lobbyIndex = (lobbyIndex + 1) % lobbyPlaylist.length;
  showLobbyItem(lobbyPlaylist[lobbyIndex]);
}

function armLobbyRotate(ms, gen) {
  clearLobbyRotate();
  if (lobbyPlaylist.length <= 1) return;
  lobbyRotateTimer = setTimeout(() => {
    if (gen !== lobbyPlaybackGen) return;
    advanceLobby();
  }, ms);
}

/** @param {import('./state.js').MediaItem} [item] */
function showLobbyItem(item) {
  lobbyPlaybackGen += 1;
  const gen = lobbyPlaybackGen;
  unbindYoutube?.();
  unbindYoutube = null;
  detachLobbyVideo?.();
  detachLobbyVideo = null;
  clearLobbyRotate();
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
    const embed = youtubePlaybackEmbed(item.embedUrl || item.url, {
      muted: !lobbyWithAudio,
      loop: lobbyPlaylist.length <= 1,
    });
    assignFrame(els.lobbyYoutube, embed);
    hideLobbyAudioHint();
    if (lobbyPlaylist.length > 1) {
      const itemDuration = Math.max(15, Number(item.durationSec || 30));
      armLobbyRotate(itemDuration * 1000, gen);
      unbindYoutube = bindYoutubePlayer(els.lobbyYoutube, {
        onEnded: () => {
          if (gen === lobbyPlaybackGen) advanceLobby();
        },
        onDuration: (seconds) => {
          if (gen !== lobbyPlaybackGen) return;
          armLobbyRotate(Math.ceil(seconds * 1000) + 800, gen);
        },
      });
    }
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
    if (els.lobbyVideo) els.lobbyVideo.loop = lobbyPlaylist.length <= 1;
    startVideo(els.lobbyVideo, url, undefined, { muted: !lobbyWithAudio });
    hideLobbyAudioHint();
    if (els.lobbyVideo) {
      els.lobbyVideo.muted = !lobbyWithAudio;
      els.lobbyVideo.volume = 1;
      els.lobbyVideo.play().catch(() => {});
    }
    const video = els.lobbyVideo;
    if (video && lobbyPlaylist.length > 1) {
      const onMeta = () => {
        if (gen !== lobbyPlaybackGen) return;
        const d = video.duration;
        if (Number.isFinite(d) && d > 0) armLobbyRotate(Math.ceil(d * 1000) + 400, gen);
      };
      const onEnd = () => {
        if (gen === lobbyPlaybackGen) advanceLobby();
      };
      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('ended', onEnd);
      detachLobbyVideo = () => {
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('ended', onEnd);
      };
      if (video.readyState >= 1) onMeta();
    }
  } else {
    els.lobbyVideo?.pause();
    els.lobbyVideo?.classList.add('hidden');
    els.lobbyImage?.classList.remove('hidden');
    if (els.lobbyImage) els.lobbyImage.src = url;
    if (frame && url) frame.style.setProperty('--lobby-blur', `url("${url.replaceAll('"', '')}")`);
    if (isStillImage(item)) {
      const ms = Math.max(3000, Number(item.durationSec || 12) * 1000);
      armLobbyRotate(ms, gen);
    }
  }
}

/** @param {import('./state.js').LobbyState} state */
function lobbyStateSig(state) {
  const items = (state?.playlist || [])
    .map((item) => `${item.kind}:${item.embedUrl || item.url}:${item.durationSec}`)
    .join('|');
  return `${state?.name || ''}\n${state?.licenseBlocked ? 'blocked' : 'active'}\nwithAudio:${state?.withAudio !== false}\n${items}`;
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
  
  const nextWithAudio = state?.withAudio !== false;
  const audioChanged = nextWithAudio !== lobbyWithAudio;
  lobbyWithAudio = nextWithAudio;

  if (lobbyWithAudio) {
    lobbyAudioUnlocked = true;
    hideLobbyAudioHint();
    if (els.lobbyVideo) {
      els.lobbyVideo.muted = false;
      els.lobbyVideo.volume = 1;
      els.lobbyVideo.play().catch(() => {});
    }
    if (els.lobbyYoutube && !els.lobbyYoutube.classList.contains('hidden')) {
      const src = els.lobbyYoutube.getAttribute('src');
      if (src) {
        assignFrame(
          els.lobbyYoutube,
          youtubePlaybackEmbed(src, { muted: false, loop: lobbyPlaylist.length <= 1 }),
        );
      }
    }
  }

  const sig = lobbyStateSig(state);
  if (sig === lobbySig) {
    if (audioChanged && lobbyPlaylist.length > 0) {
      showLobbyItem(lobbyPlaylist[lobbyIndex]);
    }
    return;
  }
  lobbySig = sig;
  const newPlaylist = Array.isArray(state.playlist) ? state.playlist : [];
  if (lobbyPlaylist.length === 0 || newPlaylist.length === 0) {
    lobbyPlaylist = newPlaylist;
    lobbyIndex = 0;
    showLobbyItem(lobbyPlaylist[0] || null);
  } else {
    // Non-disruptive update: update playlist array in background without interrupting current playing item if still present
    const currentItem = lobbyPlaylist[lobbyIndex];
    lobbyPlaylist = newPlaylist;
    if (currentItem) {
      const foundIdx = lobbyPlaylist.findIndex(
        (it) =>
          (currentItem.mediaAssetId && it.mediaAssetId === currentItem.mediaAssetId) ||
          (currentItem.url && it.url === currentItem.url)
      );
      if (foundIdx !== -1) {
        lobbyIndex = foundIdx;
      } else {
        lobbyIndex = 0;
        showLobbyItem(lobbyPlaylist[0]);
      }
    } else {
      lobbyIndex = 0;
      showLobbyItem(lobbyPlaylist[0]);
    }
  }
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
