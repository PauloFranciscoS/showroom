/** Faixa informativa (ticker) da quadra. */
import { els } from './dom.js';

/** @type {string[]} */
let tickerParts = [];
let tickerPartIndex = 0;
/** @type {ReturnType<typeof setTimeout>|null} */
let tickerRotateTimer = null;

/**
 * Espaços duplos (ou |) separam partes — cada parte passa numa rotação do ticker.
 * @param {Array<{text?: string, active?: boolean}>} [items]
 * @returns {string[]}
 */
export function splitTickerParts(items) {
  const parts = [];
  for (const item of items || []) {
    if (!item?.active || !item.text) continue;
    const chunks = String(item.text)
      .split(/\s{2,}|\s*\|\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (chunks.length) parts.push(...chunks);
  }
  return parts.length ? parts : ['ArenaSport — placar ao vivo'];
}

/**
 * @param {string} text
 * @returns {number} duração (s) da animação marquee para o texto.
 */
export function tickerDurationSec(text) {
  return Math.min(36, Math.max(12, 8 + String(text).length * 0.22));
}

function showTickerPart(text) {
  if (!els.tickerTrack) return;
  els.tickerTrack.classList.remove('marquee-run');
  els.tickerTrack.textContent = text;
  const durationSec = tickerDurationSec(text);
  els.tickerTrack.style.setProperty('--marquee-duration', `${durationSec}s`);
  void els.tickerTrack.offsetWidth;
  els.tickerTrack.classList.add('marquee-run');
  return durationSec;
}

function scheduleNextTickerPart() {
  if (tickerRotateTimer) {
    clearTimeout(tickerRotateTimer);
    tickerRotateTimer = null;
  }
  if (tickerParts.length <= 1) return;
  const current = tickerParts[tickerPartIndex] || '';
  const ms = tickerDurationSec(current) * 1000;
  tickerRotateTimer = setTimeout(() => {
    tickerPartIndex = (tickerPartIndex + 1) % tickerParts.length;
    showTickerPart(tickerParts[tickerPartIndex]);
    scheduleNextTickerPart();
  }, ms);
}

/** @param {Array<{text?: string, active?: boolean}>} [items] */
export function renderTicker(items) {
  if (tickerRotateTimer) {
    clearTimeout(tickerRotateTimer);
    tickerRotateTimer = null;
  }
  tickerParts = splitTickerParts(items);
  tickerPartIndex = 0;
  showTickerPart(tickerParts[0]);
  scheduleNextTickerPart();
}
