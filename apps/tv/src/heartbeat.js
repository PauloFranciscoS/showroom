/** Heartbeats periódicos (quadra via socket + REST; divulgação via REST). */
import { handleSessionLost } from './binding-watch.js';
import { API_URL, HEARTBEAT_MS } from './config.js';
import { applySnapshot } from './court/scoreboard.js';
import { setConnected } from './dom.js';
import { applyLobbyState } from './lobby.js';
import { app } from './state.js';

/** @type {ReturnType<typeof setInterval>|null} */
let heartbeatInterval = null;

/** Para o heartbeat ativo (quadra ou divulgação). */
export function stopHeartbeat() {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
}

/** Heartbeat da TV de divulgação. */
export function startDisplayHeartbeat() {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  heartbeatInterval = setInterval(() => {
    if (!app.deviceToken) return;
    fetch(`${API_URL}/api/displays/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken: app.deviceToken }),
    })
      .then((r) => {
        if (!r.ok) {
          // Apenas revoga a sessão se o token foi explicitamente rejeitado pelo servidor (401/404).
          // Erros 5xx ou oscilação de gateway não despareiam a TV da loja.
          if (r.status === 401 || r.status === 404) {
            void handleSessionLost();
          } else {
            setConnected(false);
          }
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (!data) return;
        if (data.state) applyLobbyState(data.state);
        setConnected(true);
      })
      .catch(() => {
        setConnected(false);
      });
  }, HEARTBEAT_MS);
}

/** Heartbeat da TV de quadra. */
export function startHeartbeat() {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  heartbeatInterval = setInterval(() => {
    const { socket, deviceToken } = app;
    if (!deviceToken || !socket?.connected) return;
    socket.emit('tv:heartbeat', { deviceToken }, (res) => {
      if (res?.revoked) void handleSessionLost();
    });
    fetch(`${API_URL}/api/tv/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken }),
    })
      .then((r) => {
        if (!r.ok) {
          if (r.status === 401 || r.status === 404) {
            void handleSessionLost();
          }
          return null;
        }
        return r.json();
      })
      .then((data) => {
        if (data?.snapshot) applySnapshot(data.snapshot);
      })
      .catch(() => {});
  }, HEARTBEAT_MS);
}
