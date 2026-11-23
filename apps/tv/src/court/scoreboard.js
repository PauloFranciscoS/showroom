/** Placar da quadra, banner de reset dual e aplicação do snapshot completo. */
import { els, showDisplay } from '../dom.js';
import { app } from '../state.js';
import { renderTicker } from '../ticker.js';
import { applyLayout, applyPresentation } from './layout.js';
import { renderCourtMedia } from './media.js';
import { renderQr, updateQrRowVisibility } from './qr.js';
import { updateSessionBookingLabel, updateTimer } from './timer.js';

/**
 * @param {'A'|'B'} side
 * @param {import('../state.js').Match['score']} [score]
 */
function metaText(side, score) {
  if (!score) return '';
  const s = side === 'A' ? score.sideA : score.sideB;
  const parts = [];
  if (s.games) parts.push(`Games ${s.games}`);
  if (s.sets) parts.push(`Sets ${s.sets}`);
  if (s.advantage) parts.push('Ad');
  return parts.join(' · ');
}

/**
 * @param {HTMLElement} el
 * @param {string} name
 * @param {string|null} color
 */
function setSideLabel(el, name, color) {
  el.innerHTML = '';
  if (color) {
    const dot = document.createElement('span');
    dot.className = 'label-dot';
    dot.style.background = color;
    el.appendChild(dot);
  }
  el.appendChild(document.createTextNode(name));
}

/** @param {import('../state.js').Snapshot} state */
function renderScore(state) {
  const match = state?.match;
  const colorA = match?.sideAColor || state?.controls?.A?.color || null;
  const colorB = match?.sideBColor || state?.controls?.B?.color || null;
  if (!match) {
    els.pointsA.textContent = '—';
    els.pointsB.textContent = '—';
    setSideLabel(els.labelA, 'Lado A', colorA);
    setSideLabel(els.labelB, 'Lado B', colorB);
    els.metaA.textContent = 'Aguardando próximo horário';
    els.metaB.textContent = 'Aguardando próximo horário';
    els.gameType.textContent = state?.gameType?.name || '';
    return;
  }
  setSideLabel(els.labelA, match.sideALabel, colorA);
  setSideLabel(els.labelB, match.sideBLabel, colorB);
  els.pointsA.textContent = match.score.sideA.pointLabel;
  els.pointsB.textContent = match.score.sideB.pointLabel;
  els.metaA.textContent = metaText('A', match.score);
  els.metaB.textContent = metaText('B', match.score);
  els.gameType.textContent = state.gameType?.name || '';
}

/** @param {import('../state.js').ResetPending} pending */
function resetBannerMessage(pending) {
  if (!pending) return '';
  const a = Boolean(pending.sideA);
  const b = Boolean(pending.sideB);
  if (a && !b) return 'Reset: aguardando o Controle B confirmar';
  if (b && !a) return 'Reset: aguardando o Controle A confirmar';
  if (a && b) return 'Reset confirmado…';
  return 'Reset: aguardando confirmação';
}

/** @param {import('../state.js').ResetPending|null|undefined} pending */
export function applyResetPending(pending) {
  const showReset =
    pending &&
    (pending.sideA || pending.sideB) &&
    (!pending.expiresAt || new Date(pending.expiresAt) > new Date());
  els.resetBanner?.classList.toggle('hidden', !showReset);
  if (els.resetBannerText) {
    els.resetBannerText.textContent = showReset
      ? resetBannerMessage(pending)
      : '';
  }
}

/**
 * Aplica o snapshot completo da quadra (guarda-o em `app.snapshot`).
 * @param {import('../state.js').Snapshot} state
 */
export async function applySnapshot(state) {
  app.snapshot = state;
  showDisplay();
  els.courtName.textContent = state.courtName || 'Quadra';
  applyPresentation(state);
  applyLayout(state.layout, state);
  if (state.presentationMode !== 'broadcast') {
    renderScore(state);
    renderTicker(state.ticker);
    await renderQr(state.controls);
    updateQrRowVisibility(state);
    updateSessionBookingLabel(state);
    updateTimer(state.session);
    applyResetPending(state.resetPending);
  } else {
    els.sessionBooking?.classList.add('hidden');
    els.resetBanner?.classList.add('hidden');
    renderTicker(state.ticker);
  }
  renderCourtMedia(state);
}
