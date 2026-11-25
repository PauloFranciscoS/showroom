import { isDisplayMode } from './mode.js';

/** Referências aos elementos do DOM (ids definidos em index.html). */
export const els = {
  pairing: document.getElementById('pairing'),
  display: document.getElementById('display'),
  lobby: document.getElementById('lobby'),
  pairingCode: document.getElementById('pairing-code'),
  pairingStatus: document.getElementById('pairing-status'),
  pairingHelp: document.getElementById('pairing-help'),
  courtName: document.getElementById('court-name'),
  conn: document.getElementById('conn'),
  timer: document.getElementById('timer'),
  sessionBooking: document.getElementById('session-booking'),
  mainGrid: document.getElementById('main-grid'),
  pointsA: document.getElementById('points-a'),
  pointsB: document.getElementById('points-b'),
  labelA: document.getElementById('label-a'),
  labelB: document.getElementById('label-b'),
  metaA: document.getElementById('meta-a'),
  metaB: document.getElementById('meta-b'),
  gameType: document.getElementById('game-type'),
  resetBanner: document.getElementById('reset-banner'),
  resetBannerText: document.getElementById('reset-banner-text'),
  sessionAlert: document.getElementById('session-alert'),
  sessionAlertText: document.getElementById('session-alert-text'),
  video: document.getElementById('video'),
  courtYoutube: document.getElementById('court-youtube'),
  videoZone: document.getElementById('video-zone'),
  videoPlaceholder: document.getElementById('video-placeholder'),
  qrRow: document.getElementById('qr-row'),
  qrA: document.getElementById('qr-a'),
  qrB: document.getElementById('qr-b'),
  qrCardA: document.getElementById('qr-card-a'),
  qrCardB: document.getElementById('qr-card-b'),
  qrConnectedA: document.getElementById('qr-connected-a'),
  qrConnectedB: document.getElementById('qr-connected-b'),
  qrLabelA: document.getElementById('qr-label-a'),
  qrLabelB: document.getElementById('qr-label-b'),
  ticker: document.getElementById('ticker'),
  tickerTrack: document.getElementById('ticker-track'),
  frame: document.getElementById('frame'),
  lobbyName: document.getElementById('lobby-name'),
  lobbyConn: document.getElementById('lobby-conn'),
  lobbyVideo: document.getElementById('lobby-video'),
  lobbyImage: document.getElementById('lobby-image'),
  lobbyYoutube: document.getElementById('lobby-youtube'),
  lobbyEmpty: document.getElementById('lobby-empty'),
  lobbyBlocked: document.getElementById('lobby-blocked'),
  blockedBrand: document.getElementById('blocked-brand'),
  lobbyAudioHint: document.getElementById('lobby-audio-hint'),
  lobbyMessage: document.getElementById('lobby-message'),
  lobbyTickerTrack: document.getElementById('lobby-ticker-track'),
};

/** @param {boolean} online */
export function setConnected(online) {
  const dot = isDisplayMode() ? els.lobbyConn : els.conn;
  if (!dot) return;
  dot.classList.toggle('online', online);
  dot.classList.toggle('offline', !online);
}

/** Mostra o ecrã da quadra (placar). */
export function showDisplay() {
  els.pairing.classList.add('hidden');
  els.lobby?.classList.add('hidden');
  els.display.classList.remove('hidden');
}

/** Mostra o ecrã de divulgação. */
export function showLobby() {
  els.pairing.classList.add('hidden');
  els.display.classList.add('hidden');
  els.lobby?.classList.remove('hidden');
}

/** Mostra o ecrã de pareamento. */
export function showPairing() {
  els.display.classList.add('hidden');
  els.lobby?.classList.add('hidden');
  els.pairing.classList.remove('hidden');
  if (els.pairingHelp) {
    els.pairingHelp.textContent =
      'No painel, vincule este código na quadra (Operação) ou em Cadastros → TVs de divulgação. A TV ajusta o modo sozinha.';
  }
}
