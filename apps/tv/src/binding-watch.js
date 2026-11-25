/** Vigilância do vínculo da TV: quadra ↔ divulgação, ou revogação local. */
import { API_URL, BINDING_WATCH_MS } from './config.js';
import { applySnapshot } from './court/scoreboard.js';
import { els, setConnected, showDisplay, showLobby, showPairing } from './dom.js';
import { startDisplayHeartbeat, startHeartbeat, stopHeartbeat } from './heartbeat.js';
import { applyLobbyState, resetLobbyState } from './lobby.js';
import { goToMode, isDisplayMode } from './mode.js';
import { beginPairing } from './pairing.js';
import { registerDeviceSocket } from './socket.js';
import { app } from './state.js';
import { clearStoredTokens, persistToken, storedTokens } from './storage.js';

/**
 * @typedef {{ redirected: true }
 *   | { mode: 'display', state: import('./state.js').LobbyState }
 *   | { mode: 'court', snapshot: import('./state.js').Snapshot, courtName?: string }
 *   | null} BindingResolution
 */

/** @type {ReturnType<typeof setInterval>|null} */
let bindingWatchTimer = null;

/**
 * @param {string|null} token
 * @returns {Promise<{ok: boolean, state?: import('./state.js').LobbyState, revoked?: boolean, networkError?: boolean}>}
 */
export async function probeDisplayToken(token) {
  if (!token) return { ok: false, revoked: true };
  try {
    const res = await fetch(`${API_URL}/api/displays/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken: token }),
    });
    if (!res.ok) {
      const revoked = res.status === 401 || res.status === 404;
      return { ok: false, revoked, status: res.status };
    }
    const data = await res.json();
    return { ok: true, state: data.state };
  } catch {
    return { ok: false, networkError: true };
  }
}

/**
 * @param {string|null} token
 * @returns {Promise<{ok: boolean, snapshot?: import('./state.js').Snapshot, courtName?: string, revoked?: boolean, networkError?: boolean}>}
 */
export async function probeCourtToken(token) {
  if (!token) return { ok: false, revoked: true };
  try {
    const res = await fetch(`${API_URL}/api/tv/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken: token }),
    });
    if (!res.ok) {
      const revoked = res.status === 401 || res.status === 404;
      return { ok: false, revoked, status: res.status };
    }
    const data = await res.json();
    return { ok: true, snapshot: data.snapshot, courtName: data.courtName };
  } catch {
    return { ok: false, networkError: true };
  }
}

/**
 * Descobre quadra vs divulgação pelos tokens guardados (o que o dashboard vinculou).
 * @returns {Promise<BindingResolution | { keepSession: true }>}
 */
export async function reconcileBindingWithApi() {
  const tokens = storedTokens();
  let hasNetworkError = false;
  let allExplicitlyRevoked = true;

  for (const tok of tokens) {
    const displayHit = await probeDisplayToken(tok);
    if (displayHit.ok) {
      persistToken(tok, true);
      if (goToMode(true)) return { redirected: true };
      return { mode: 'display', state: displayHit.state };
    }
    if (displayHit.networkError) {
      hasNetworkError = true;
      allExplicitlyRevoked = false;
    } else if (!displayHit.revoked) {
      allExplicitlyRevoked = false;
    }
  }

  for (const tok of tokens) {
    const courtHit = await probeCourtToken(tok);
    if (courtHit.ok) {
      persistToken(tok, false);
      if (goToMode(false)) return { redirected: true };
      return {
        mode: 'court',
        snapshot: courtHit.snapshot,
        courtName: courtHit.courtName,
      };
    }
    if (courtHit.networkError) {
      hasNetworkError = true;
      allExplicitlyRevoked = false;
    } else if (!courtHit.revoked) {
      allExplicitlyRevoked = false;
    }
  }

  // Se a requisição falhou por erro de rede ou instabilidade temporária (5xx),
  // NUNCA despareia a TV! Mantém os tokens e aguarda reconexão.
  if (hasNetworkError || !allExplicitlyRevoked) {
    setConnected(false);
    return { keepSession: true };
  }

  clearStoredTokens();
  app.deviceToken = null;
  return null;
}

export function stopBindingWatch() {
  if (bindingWatchTimer) {
    clearInterval(bindingWatchTimer);
    bindingWatchTimer = null;
  }
}

/** Token rejeitado: tenta reencontrar o vínculo; se não houver, volta ao pareamento. */
export async function handleSessionLost() {
  const resolved = await reconcileBindingWithApi();
  if (resolved?.redirected) return;
  if (resolved?.mode === 'display') {
    applyLobbyState(resolved.state);
    registerDeviceSocket();
    startDisplayHeartbeat();
    showLobby();
    startBindingWatch();
    return;
  }
  if (resolved?.mode === 'court') {
    showDisplay();
    if (resolved.courtName) els.courtName.textContent = resolved.courtName;
    await applySnapshot(resolved.snapshot);
    registerDeviceSocket();
    startHeartbeat();
    startBindingWatch();
    return;
  }
  if (resolved && 'keepSession' in resolved && resolved.keepSession) return;
  revokeLocalSession();
}

export function startBindingWatch() {
  stopBindingWatch();
  bindingWatchTimer = setInterval(async () => {
    if (!app.deviceToken) return;
    const expectDisplay = isDisplayMode();
    const probe = expectDisplay ? probeDisplayToken : probeCourtToken;
    const hit = await probe(app.deviceToken);
    if (hit.ok) return;
    if (hit.networkError || !hit.revoked) {
      setConnected(false);
      return;
    }
    await handleSessionLost();
  }, BINDING_WATCH_MS);
}

/** Apaga tokens e estado local e reinicia o pareamento. */
export function revokeLocalSession() {
  stopBindingWatch();
  clearStoredTokens();
  app.deviceToken = null;
  app.snapshot = null;
  resetLobbyState();
  stopHeartbeat();
  setConnected(false);
  showPairing();
  void beginPairing();
}
