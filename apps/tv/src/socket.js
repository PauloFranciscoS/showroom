/** Ligação socket.io e handlers de eventos da TV. */
import { io } from 'socket.io-client';
import { handleSessionLost, revokeLocalSession, startBindingWatch } from './binding-watch.js';
import { WS_URL } from './config.js';
import { applyLayout } from './court/layout.js';
import { renderQr, updateQrRowVisibility } from './court/qr.js';
import { applyResetPending, applySnapshot } from './court/scoreboard.js';
import { els, setConnected, showDisplay, showLobby } from './dom.js';
import { runDisplayHeartbeat, startDisplayHeartbeat, startHeartbeat } from './heartbeat.js';
import { applyLobbyState } from './lobby.js';
import { goToMode, isDisplayMode } from './mode.js';
import { clearPendingPairing, joinPairingRoom } from './pairing.js';
import { app } from './state.js';
import { persistToken } from './storage.js';

/** Regista o dispositivo na sala do socket (`tv:register`). */
export function registerDeviceSocket() {
  if (!app.deviceToken || !app.socket?.connected) return;
  app.socket.emit('tv:register', { deviceToken: app.deviceToken });
}

/** Autentica o socket com o token atual (quadra: `tv:auth` + `state:sync`). */
async function syncSocketAuth() {
  if (!app.deviceToken) return;
  if (isDisplayMode()) {
    registerDeviceSocket();
    return;
  }
  const res = await new Promise((resolve) => {
    app.socket.emit('tv:auth', { deviceToken: app.deviceToken }, resolve);
  });
  if (res?.ok && res.snapshot) {
    await applySnapshot(res.snapshot);
    registerDeviceSocket();
    app.socket.emit('state:sync');
    return;
  }
  await handleSessionLost();
}

/** Cria (ou recria) a ligação socket.io e liga os handlers. */
export function connectSocket() {
  if (app.socket) app.socket.disconnect();
  const socket = io(WS_URL, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
    randomizationFactor: 0.4,
  });
  app.socket = socket;

  socket.on('connect', async () => {
    setConnected(true);
    if (app.deviceToken) await syncSocketAuth();
    else joinPairingRoom();
  });

  socket.on('disconnect', () => setConnected(false));

  socket.on('tv:unpaired', () => {
    revokeLocalSession();
  });

  socket.on('display:refresh', () => {
    if (app.deviceToken && isDisplayMode()) {
      runDisplayHeartbeat();
    }
  });

  socket.on('paired', async (payload) => {
    const token = payload?.deviceToken;
    if (!token) return;
    clearPendingPairing();

    if (payload.kind === 'display') {
      persistToken(token, true);
      if (goToMode(true)) return;
      els.pairingStatus.textContent = `Vinculada: ${payload.name || 'Divulgação'}`;
      applyLobbyState(payload.state);
      registerDeviceSocket();
      startDisplayHeartbeat();
      showLobby();
      startBindingWatch();
      return;
    }

    persistToken(token, false);
    if (goToMode(false)) return;
    els.pairingStatus.textContent = `Vinculada: ${payload.courtName || 'Quadra'}`;
    await applySnapshot(payload.snapshot);
    socket.emit('tv:auth', { deviceToken: app.deviceToken });
    registerDeviceSocket();
    startHeartbeat();
    showDisplay();
    startBindingWatch();
  });

  socket.on('state:update', (state) => applySnapshot(state));
  socket.on('score:changed', () => {
    if (app.snapshot) socket.emit('state:sync');
  });
  socket.on('session:changed', () => socket.emit('state:sync'));
  socket.on('controls:rotated', (controls) => {
    const { snapshot } = app;
    if (snapshot) {
      snapshot.controls = controls;
      renderQr(controls);
      updateQrRowVisibility(snapshot);
    }
  });
  socket.on('layout:changed', (layout) => {
    if (app.snapshot) applyLayout(layout, app.snapshot);
  });
  socket.on('reset:pending', (pending) => {
    if (app.snapshot) app.snapshot.resetPending = pending;
    applyResetPending(pending);
  });
}
