/** Pareamento: código + segredo, sala `pairing:join` e replay do token. */
import { API_URL } from './config.js';
import { els, showPairing } from './dom.js';
import { app } from './state.js';
import { persistToken } from './storage.js';

/**
 * Código + segredo do pareamento em curso (reentra na sala após reconexão do socket).
 * @type {{code: string, secret: string} | null}
 */
let pendingPairing = null;

/** Esquece o pareamento em curso (TV já vinculada). */
export function clearPendingPairing() {
  pendingPairing = null;
}

/** @returns {Promise<{code: string, secret: string}>} */
async function fetchPairingCode() {
  const res = await fetch(`${API_URL}/api/tv/pairing-code`, { method: 'POST' });
  if (!res.ok) throw new Error('Falha ao gerar código');
  return res.json();
}

/** Entra (ou reentra) na sala de pareamento com `{code, secret}`. */
export function joinPairingRoom() {
  if (!pendingPairing || !app.socket) return;
  app.socket.emit('pairing:join', pendingPairing, (ack) => {
    // Vinculada enquanto a TV estava sem ligação: guarda o token e recarrega no modo certo.
    if (ack?.ok && ack.replay?.deviceToken) {
      pendingPairing = null;
      persistToken(ack.replay.deviceToken, ack.replay.kind === 'display');
      window.location.reload();
      return;
    }
    if (ack && ack.ok === false) {
      pendingPairing = null;
      els.pairingStatus.textContent = 'Código expirado. A gerar outro…';
      setTimeout(() => beginPairing(), 2000);
    }
  });
}

/** Gera um novo código e aguarda o vínculo. */
export async function beginPairing() {
  showPairing();
  els.pairingStatus.textContent = 'Gerando código…';
  try {
    const { code, secret } = await fetchPairingCode();
    pendingPairing = { code, secret };
    els.pairingCode.textContent = code;
    els.pairingStatus.textContent = 'Aguardando o admin vincular…';
    joinPairingRoom();
  } catch (e) {
    els.pairingStatus.textContent = 'Não deu para gerar o código. Recarregue a página.';
  }
}
