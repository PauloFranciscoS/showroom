/** Modo de apresentação (placar vs broadcast) e layout/cores da quadra. */
import { els } from '../dom.js';
import { updateQrRowVisibility } from './qr.js';
import { hideSessionAlert } from './timer.js';

/** @param {import('../state.js').Snapshot} state */
export function applyPresentation(state) {
  const broadcast = state?.presentationMode === 'broadcast';
  els.frame?.classList.toggle('presentation-broadcast', broadcast);
  if (broadcast) {
    els.mainGrid?.classList.remove('hidden');
    els.videoZone?.classList.remove('hidden');
    els.qrRow?.classList.add('hidden');
    els.timer?.classList.add('hidden');
    hideSessionAlert();
    const showTicker =
      state?.layout?.showTicker !== false &&
      Array.isArray(state?.ticker) &&
      state.ticker.some((t) => t?.active !== false && String(t?.text || '').trim());
    els.ticker?.classList.toggle('hidden', !showTicker);
  } else {
    els.ticker?.classList.toggle('hidden', state?.layout ? !state.layout.showTicker : false);
    els.timer?.classList.toggle('hidden', state?.layout ? !state.layout.showSessionTimer : false);
    updateQrRowVisibility(state);
  }
}

/**
 * @param {Object} layout
 * @param {import('../state.js').Snapshot} [state]
 */
export function applyLayout(layout, state) {
  if (!layout) return;
  const root = document.documentElement;
  const broadcast = els.frame?.classList.contains('presentation-broadcast');
  if (broadcast) {
    root.style.setProperty('--ticker-h', `${layout.tickerHeightPx ?? 56}px`);
    const hasTicker =
      layout.showTicker &&
      Array.isArray(state?.ticker) &&
      state.ticker.some((t) => t?.active !== false && String(t?.text || '').trim());
    els.ticker?.classList.toggle('hidden', !hasTicker);
    return;
  }
  root.style.setProperty('--bg', layout.backgroundColor || '#0b1f17');
  root.style.setProperty('--accent', layout.accentColor || '#3dd68c');
  root.style.setProperty('--text', layout.textColor || '#f4fff8');
  root.style.setProperty('--frame-pad', `${layout.framePaddingPx ?? 16}px`);
  root.style.setProperty('--ticker-h', `${layout.tickerHeightPx ?? 56}px`);
  root.style.setProperty('--font', layout.fontFamily || 'Segoe UI, Tahoma, sans-serif');
  els.frame.style.background = layout.backgroundColor || '#0b1f17';

  const hasMedia = Boolean(state?.mediaUrl || state?.mediaPlaylist?.length);
  const score = 50;
  const video = 50;
  if (layout.showVideo || hasMedia) {
    els.videoZone.classList.remove('hidden');
    els.mainGrid.style.gridTemplateColumns = `${score}% ${video}%`;
  } else {
    els.videoZone.classList.add('hidden');
    els.mainGrid.style.gridTemplateColumns = '1fr';
  }
  els.ticker.classList.toggle('hidden', !layout.showTicker);
  els.timer.classList.toggle('hidden', !layout.showSessionTimer);
  if (state) updateQrRowVisibility(state);
}
