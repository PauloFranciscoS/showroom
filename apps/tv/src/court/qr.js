/** QR codes dos controles A/B. */
import QRCode from 'qrcode';
import { QR_PX } from '../config.js';
import { els } from '../dom.js';

/**
 * @param {import('../state.js').Controls} [controls]
 * @returns {boolean}
 */
function bothControlsConnected(controls) {
  const a = controls?.A;
  const b = controls?.B;
  return Boolean(a?.claimed || a?.displayName) && Boolean(b?.claimed || b?.displayName);
}

/**
 * Esconde a linha de QR quando o layout não a mostra ou ambos os controles estão ligados.
 * @param {import('../state.js').Snapshot} state
 */
export function updateQrRowVisibility(state) {
  if (!state || state.presentationMode === 'broadcast') return;
  const layout = state.layout;
  const hide =
    !layout?.showQrCodes ||
    bothControlsConnected(state.controls);
  els.qrRow?.classList.toggle('hidden', hide);
}

/**
 * @param {'A'|'B'} side
 * @param {import('../state.js').ControlSide} [ctrl]
 * @param {HTMLCanvasElement|null} canvas
 * @param {HTMLElement|null} card
 * @param {HTMLElement|null} connectedEl
 * @param {HTMLElement|null} labelEl
 */
async function renderQrSide(side, ctrl, canvas, card, connectedEl, labelEl) {
  if (!ctrl) return;
  const claimed = Boolean(ctrl.claimed || ctrl.displayName);
  card?.classList.toggle('connected', claimed);
  connectedEl?.classList.toggle('hidden', !claimed);
  if (labelEl) {
    labelEl.textContent = claimed
      ? `Controle ${side} · ${ctrl.displayName || 'ligado'}`
      : `Controle ${side}`;
  }
  if (claimed) return;
  if (!ctrl.url || !canvas) return;
  await QRCode.toCanvas(canvas, ctrl.url, { width: QR_PX, margin: 1 });
}

/** @param {import('../state.js').Controls} [controls] */
export async function renderQr(controls) {
  if (!controls) return;
  await renderQrSide('A', controls.A, els.qrA, els.qrCardA, els.qrConnectedA, els.qrLabelA);
  await renderQrSide('B', controls.B, els.qrB, els.qrCardB, els.qrConnectedB, els.qrLabelB);
}
