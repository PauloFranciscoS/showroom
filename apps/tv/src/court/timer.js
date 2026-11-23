/** Cronómetro da sessão, alerta dos 10 minutos e nome do cliente. */
import { ALERT_VISIBLE_MS, TEN_MIN_MS } from '../config.js';
import { els } from '../dom.js';

/** @type {ReturnType<typeof setInterval>|null} */
let timerInterval = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let sessionAlertTimer = null;
/** @type {string|null} */
let sessionAlertShownFor = null;

export function hideSessionAlert() {
  if (sessionAlertTimer) {
    clearTimeout(sessionAlertTimer);
    sessionAlertTimer = null;
  }
  els.sessionAlert?.classList.add('hidden');
}

/** @param {number} remainingMs */
function showTenMinuteAlert(remainingMs) {
  if (!els.sessionAlert || !els.sessionAlertText) return;
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const label =
    m >= 10
      ? 'Faltam 10 minutos para o encerramento'
      : `Faltam ${m}:${String(s).padStart(2, '0')} para o encerramento`;
  els.sessionAlertText.textContent = label;
  els.sessionAlert.classList.remove('hidden');
  if (sessionAlertTimer) clearTimeout(sessionAlertTimer);
  sessionAlertTimer = setTimeout(() => {
    els.sessionAlert.classList.add('hidden');
    sessionAlertTimer = null;
  }, ALERT_VISIBLE_MS);
}

/** @param {string} [full] */
function firstNameFrom(full) {
  if (!full) return '';
  return full.trim().split(/\s+/)[0] || full;
}

/** @param {import('../state.js').Snapshot} state */
export function updateSessionBookingLabel(state) {
  const el = els.sessionBooking;
  if (!el) return;
  const name =
    state?.sessionBooking?.customerName ||
    state?.nextBooking?.customerName ||
    '';
  if (!name || state?.presentationMode === 'broadcast') {
    el.textContent = '';
    el.classList.add('hidden');
    return;
  }
  el.textContent = firstNameFrom(name);
  el.classList.remove('hidden');
}

/** @param {import('../state.js').CourtSession|null|undefined} session */
export function updateTimer(session) {
  if (timerInterval) clearInterval(timerInterval);
  if (!session || session.status === 'ended' || (!session.endsAt && session.status !== 'paused')) {
    els.timer.textContent = '--:--';
    hideSessionAlert();
    return;
  }
  const sessionKey = session.id || session.endsAt || 'session';
  const tick = () => {
    let ms = 0;
    if (session.status === 'paused') {
      ms = session.pausedRemainingMs || 0;
    } else if (session.endsAt) {
      ms = Math.max(0, new Date(session.endsAt).getTime() - Date.now());
    }
    const totalSec = Math.floor(ms / 1000);
    const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    els.timer.textContent = `${m}:${s}`;

    if (
      session.status === 'active' &&
      ms > 0 &&
      ms <= TEN_MIN_MS &&
      sessionAlertShownFor !== sessionKey
    ) {
      sessionAlertShownFor = sessionKey;
      showTenMinuteAlert(ms);
    }
  };
  tick();
  timerInterval = setInterval(tick, 1000);
}
