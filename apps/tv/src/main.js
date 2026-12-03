/**
 * Arranque do cliente de TV ArenaSport.
 * Ordem: redirecionar pelo token guardado → UI de áudio → socket → reconciliar
 * vínculo com a API → quadra / divulgação / pareamento.
 */
import { reconcileBindingWithApi, startBindingWatch } from './binding-watch.js';
import { applySnapshot } from './court/scoreboard.js';
import { els, setConnected, showDisplay } from './dom.js';
import { startDisplayHeartbeat, startHeartbeat } from './heartbeat.js';
import { applyLobbyState, initDisplayAudioUi } from './lobby.js';
import { redirectToStoredTokenMode } from './mode.js';
import { beginPairing } from './pairing.js';
import { connectSocket } from './socket.js';
import { app } from './state.js';
import { BRAND_NAME, PRODUCT_MODE } from './config.js';

/** Aplica a marca da instância (título e tela de pareamento) sem tocar no resto do fluxo. */
function applyBranding() {
  document.title = `${BRAND_NAME} TV`;
  const h1 = document.querySelector('#pairing .pairing-copy h1');
  if (h1) h1.textContent = BRAND_NAME;
  if (PRODUCT_MODE === 'signage') {
    const help = document.getElementById('pairing-help');
    if (help) {
      help.textContent = 'No painel, abra "TVs divulgação" e digite este código para ligar a TV.';
    }
  }
}

async function boot() {
  initDisplayAudioUi();
  connectSocket();

  const resolved = await reconcileBindingWithApi();
  if (resolved?.redirected) return;

  if (resolved?.mode === 'display') {
    applyLobbyState(resolved.state);
    startDisplayHeartbeat();
    setConnected(true);
    startBindingWatch();
    return;
  }

  if (resolved?.mode === 'court') {
    showDisplay();
    if (resolved.courtName) els.courtName.textContent = resolved.courtName;
    await applySnapshot(resolved.snapshot);
    startHeartbeat();
    setConnected(true);
    startBindingWatch();
    return;
  }

  const { socket } = app;
  if (socket.connected) void beginPairing();
  else socket.once('connect', () => void beginPairing());
}

applyBranding();
redirectToStoredTokenMode();
boot();
