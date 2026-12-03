/** Zona de vídeo da quadra: vídeo único, YouTube ou playlist rotativa. */
import { API_URL } from '../config.js';
import { els } from '../dom.js';
import { assignFrame, mediaUrl, startVideo, youtubePlaybackEmbed } from '../media.js';

/** @type {ReturnType<typeof setTimeout>|null} */
let courtRotateTimer = null;
/** @type {import('../state.js').MediaItem[]} */
let courtPlaylist = [];
let courtIndex = 0;

function hideCourtYoutube() {
  if (!els.courtYoutube) return;
  els.courtYoutube.classList.add('hidden');
  els.courtYoutube.removeAttribute('src');
}

/** @param {import('../state.js').MediaItem} [item] */
function showCourtItem(item) {
  if (!item) {
    els.video.classList.remove('active');
    els.video.removeAttribute('src');
    hideCourtYoutube();
    els.videoPlaceholder.classList.remove('hidden');
    return;
  }
  els.videoPlaceholder.classList.add('hidden');
  if (item.kind === 'youtube' || item.mimeType === 'video/youtube') {
    els.video.pause();
    els.video.classList.remove('active');
    const embed = youtubePlaybackEmbed(item.embedUrl || item.url, { muted: false, loop: true });
    assignFrame(els.courtYoutube, embed);
    return;
  }
  hideCourtYoutube();
  const url = mediaUrl(item.url);
  els.video.classList.add('active');
  if (els.videoPlaceholder) els.videoPlaceholder.textContent = 'Sem vídeo nesta quadra';
  startVideo(els.video, url, () => {
    els.video.classList.remove('active');
    els.videoPlaceholder.classList.remove('hidden');
    els.videoPlaceholder.textContent = 'Não foi possível reproduzir o vídeo';
  });
}

function scheduleCourtRotate() {
  if (courtRotateTimer) {
    clearTimeout(courtRotateTimer);
    courtRotateTimer = null;
  }
  if (courtPlaylist.length <= 1) return;
  const current = courtPlaylist[courtIndex];
  const ms = Math.max(3000, Number(current?.durationSec || 12) * 1000);
  courtRotateTimer = setTimeout(() => {
    courtIndex = (courtIndex + 1) % courtPlaylist.length;
    showCourtItem(courtPlaylist[courtIndex]);
    scheduleCourtRotate();
  }, ms);
}

/** @param {string} [mediaUrl] */
function renderVideo(mediaUrl) {
  if (!mediaUrl) {
    els.video.classList.remove('active');
    els.video.removeAttribute('src');
    els.videoPlaceholder.classList.remove('hidden');
    return;
  }
  const url = mediaUrl.startsWith('http') ? mediaUrl : `${API_URL}${mediaUrl}`;
  els.video.classList.add('active');
  els.videoPlaceholder.classList.add('hidden');
  if (els.videoPlaceholder) els.videoPlaceholder.textContent = 'Sem vídeo nesta quadra';
  startVideo(els.video, url, () => {
    els.video.classList.remove('active');
    els.videoPlaceholder.classList.remove('hidden');
    els.videoPlaceholder.textContent = 'Não foi possível reproduzir o vídeo';
  });
}

/**
 * Atualiza a mídia da quadra; só reinicia a playlist se ela mudou.
 * @param {import('../state.js').Snapshot} state
 */
export function renderCourtMedia(state) {
  const list = Array.isArray(state?.mediaPlaylist) ? state.mediaPlaylist : [];
  if (list.length) {
    const same =
      list.length === courtPlaylist.length &&
      list.every((item, i) => item.url === courtPlaylist[i]?.url && item.kind === courtPlaylist[i]?.kind);
    courtPlaylist = list;
    if (!same) {
      courtIndex = 0;
      showCourtItem(courtPlaylist[0]);
      scheduleCourtRotate();
    }
    return;
  }
  if (courtRotateTimer) {
    clearTimeout(courtRotateTimer);
    courtRotateTimer = null;
  }
  courtPlaylist = [];
  hideCourtYoutube();
  renderVideo(state?.mediaUrl);
}
