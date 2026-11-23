const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

const COLORS = [
  '#2f9e6b',
  '#c4890a',
  '#3b82f6',
  '#dc2626',
  '#7c3aed',
  '#0f766e',
  '#ea580c',
  '#e11d48',
];

const path = location.pathname;
const match = path.match(/\/c\/([^/]+)/) || path.match(/\/([^/]+)$/);
const token = match?.[1];
const storageKey = token ? `arenasport_control_${token}` : null;
const pendingKey = token ? `arenasport_control_pending_${token}` : null;

const els = {
  setup: document.getElementById('setup'),
  waiting: document.getElementById('waiting'),
  waitingText: document.getElementById('waiting-text'),
  waitingStatus: document.getElementById('waiting-status'),
  btnCancelWait: document.getElementById('btn-cancel-wait'),
  pad: document.getElementById('pad'),
  setupTitle: document.getElementById('setup-title'),
  setupSubtitle: document.getElementById('setup-subtitle'),
  setupStatus: document.getElementById('setup-status'),
  claimForm: document.getElementById('claim-form'),
  playerName: document.getElementById('player-name'),
  playerColor: document.getElementById('player-color'),
  colorGrid: document.getElementById('color-grid'),
  title: document.getElementById('title'),
  subtitle: document.getElementById('subtitle'),
  points: document.getElementById('points'),
  meta: document.getElementById('meta'),
  status: document.getElementById('status'),
  plus: document.getElementById('btn-plus'),
  minus: document.getElementById('btn-minus'),
  reset: document.getElementById('btn-reset'),
  transferBanner: document.getElementById('transfer-banner'),
  transferText: document.getElementById('transfer-text'),
  btnApprove: document.getElementById('btn-approve-transfer'),
  btnDeny: document.getElementById('btn-deny-transfer'),
  btnDisconnect: document.getElementById('btn-disconnect'),
};

let side = null;
let busy = false;
let claimed = false;
let displayName = null;
let claimEpoch = null;
/** Chave de posse do lado (só este aparelho a tem). */
let claimKey = null;
let currentCourtName = '';
let playerColor = COLORS[0];
let pollTimer = null;
let waitingApproval = false;
let myPendingClaimId = null;

function readLocal() {
  if (!storageKey) return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeLocal(data) {
  if (!storageKey) return;
  localStorage.setItem(storageKey, JSON.stringify(data));
}

function clearLocal() {
  if (storageKey) localStorage.removeItem(storageKey);
}

function readPending() {
  if (!pendingKey) return null;
  try {
    const raw = localStorage.getItem(pendingKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writePending(data) {
  if (!pendingKey) return;
  localStorage.setItem(pendingKey, JSON.stringify(data));
}

function clearPending() {
  if (pendingKey) localStorage.removeItem(pendingKey);
  myPendingClaimId = null;
  waitingApproval = false;
}

function setStatus(target, msg, kind = '') {
  if (!target) return;
  target.textContent = msg || '';
  target.className = `status ${kind}`;
}

function showOnly(section) {
  els.setup.classList.toggle('hidden', section !== 'setup');
  els.waiting.classList.toggle('hidden', section !== 'waiting');
  els.pad.classList.toggle('hidden', section !== 'pad');
}

function kickDisconnected(message) {
  claimed = false;
  claimEpoch = null;
  claimKey = null;
  clearLocal();
  clearPending();
  showOnly('setup');
  disableAll(true);
  setStatus(els.setupStatus, message, 'error');
  schedulePoll(8000);
}

function applyPlayerColor(color) {
  playerColor = color || COLORS[0];
  document.documentElement.style.setProperty('--player', playerColor);
  els.playerColor.value = playerColor;
  els.colorGrid.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.color === playerColor);
  });
}

function buildColorGrid() {
  els.colorGrid.innerHTML = '';
  COLORS.forEach((color) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.style.background = color;
    btn.dataset.color = color;
    btn.setAttribute('aria-label', `Cor ${color}`);
    btn.addEventListener('click', () => applyPlayerColor(color));
    els.colorGrid.appendChild(btn);
  });
  applyPlayerColor(playerColor);
}

function schedulePoll(ms) {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    load().catch(() => undefined);
  }, ms);
}

function renderTransferBanner(pending) {
  if (!els.transferBanner) return;
  if (!claimed || !pending) {
    els.transferBanner.classList.add('hidden');
    return;
  }
  els.transferText.textContent = `${pending.name} quer assumir o controlo ${side}. Liberar este aparelho?`;
  els.transferBanner.classList.remove('hidden');
}

function render(view) {
  side = view.side;
  displayName = view.displayName || view.snapshot?.controls?.[side]?.displayName || null;
  claimed = Boolean(view.claimed || displayName);
  if (typeof view.claimEpoch === 'number') claimEpoch = view.claimEpoch;
  const color = view.color || view.snapshot?.controls?.[side]?.color || playerColor;
  applyPlayerColor(color);

  const name = displayName || `Lado ${side}`;
  els.title.textContent = name;
  // textContent: o nome da quadra vem do admin e não pode injetar HTML.
  if (view.courtName) currentCourtName = view.courtName;
  els.subtitle.textContent = currentCourtName;
  const chip = document.createElement('span');
  chip.className = 'player-chip';
  const dot = document.createElement('span');
  dot.className = 'player-dot';
  chip.append(dot, `Controle ${side}`);
  els.subtitle.append(chip);

  const matchData = view.snapshot?.match;
  if (!matchData) {
    els.points.textContent = '—';
    els.meta.textContent = 'Nenhuma partida ativa';
  } else {
    const s = view.side === 'A' ? matchData.score.sideA : matchData.score.sideB;
    els.points.textContent = s.pointLabel;
    const bits = [];
    if (s.games) bits.push(`Games ${s.games}`);
    if (s.sets) bits.push(`Sets ${s.sets}`);
    const scoreLine = `${matchData.sideALabel} ${matchData.score.sideA.pointLabel} × ${matchData.score.sideB.pointLabel} ${matchData.sideBLabel}`;
    els.meta.textContent = bits.length ? `${scoreLine} (${bits.join(', ')})` : scoreLine;
  }

  const pending = view.snapshot?.resetPending;
  if (pending?.sideA || pending?.sideB) {
    const waiting =
      pending.sideA && pending.sideB
        ? 'Reset confirmado'
        : `Reset: falta o lado ${pending.sideA ? 'B' : 'A'} ( +/− cancela )`;
    setStatus(els.status, waiting, 'ok');
  }

  renderTransferBanner(view.pendingClaim);
}

function disableAll(disabled) {
  els.plus.disabled = disabled;
  els.minus.disabled = disabled;
  els.reset.disabled = disabled;
  if (els.btnDisconnect) els.btnDisconnect.disabled = disabled;
}

function enterPad(view, localName, localColor, epoch, key) {
  claimEpoch = epoch;
  claimKey = key || null;
  claimed = true;
  waitingApproval = false;
  clearPending();
  writeLocal({ name: localName, color: localColor, claimEpoch: epoch, claimKey: claimKey });
  render({
    ...view,
    displayName: localName,
    color: localColor,
    claimEpoch: epoch,
    claimed: true,
  });
  showOnly('pad');
  disableAll(false);
  schedulePoll(3000);
}

async function load() {
  if (!token || token === 'index.html') {
    setStatus(els.setupStatus, 'QR inválido. Escaneie o código na TV.', 'error');
    return;
  }
  try {
    const pendingForQuery = readPending();
    const claimQuery = pendingForQuery?.id ? `?claim=${encodeURIComponent(pendingForQuery.id)}` : '';
    const res = await fetch(`${API_URL}/api/controls/${token}${claimQuery}`);
    if (res.status === 410) {
      clearLocal();
      clearPending();
      showOnly('setup');
      setStatus(els.setupStatus, 'Este horário acabou. Escaneie o QR novo na TV.', 'error');
      disableAll(true);
      return;
    }
    if (!res.ok) throw new Error('Falha ao carregar');
    const view = await res.json();
    side = view.side;
    els.setupTitle.textContent = `Controle ${view.side}`;
    els.setupSubtitle.textContent = `${view.courtName}. Informe seu nome e escolha uma cor.`;

    // Requester: handoff aprovado
    const pendingLocal = readPending();
    if (pendingLocal?.id && view.handoff?.id === pendingLocal.id) {
      enterPad(
        view,
        view.handoff.name || pendingLocal.name,
        view.handoff.color || pendingLocal.color,
        view.handoff.claimEpoch,
        view.handoff.claimKey,
      );
      setStatus(els.status, 'Controlo liberado. Pode marcar pontos.', 'ok');
      return;
    }

    // Requester a aguardar
    if (pendingLocal?.id) {
      waitingApproval = true;
      myPendingClaimId = pendingLocal.id;
      if (!view.pendingClaim || view.pendingClaim.id !== pendingLocal.id) {
        // Pedido recusado ou expirou
        clearPending();
        showOnly('setup');
        setStatus(
          els.setupStatus,
          'Pedido recusado ou expirado. Peça novamente a liberação.',
          'error',
        );
        schedulePoll(8000);
        return;
      }
      showOnly('waiting');
      els.waitingText.textContent = `Aguardando ${view.displayName || 'o aparelho ligado'} liberar o controlo ${view.side}…`;
      setStatus(els.waitingStatus, 'Não feche esta página.', '');
      schedulePoll(2000);
      return;
    }

    const local = readLocal();
    if (local && typeof local.claimEpoch === 'number') {
      // Sessões antigas (sem chave de posse) precisam de novo scan.
      if (!view.claimed || local.claimEpoch !== view.claimEpoch || !local.claimKey) {
        kickDisconnected(
          `O controlo ${view.side} foi liberado ou assumido por outro dispositivo. Escaneie o QR novamente se for você.`,
        );
        return;
      }
      claimEpoch = local.claimEpoch;
      claimKey = local.claimKey;
      claimed = true;
      render({ ...view, displayName: local.name, color: local.color, claimEpoch });
      showOnly('pad');
      disableAll(false);
      schedulePoll(view.pendingClaim ? 2000 : 4000);
      return;
    }

    if (view.claimed) {
      showOnly('setup');
      setStatus(
        els.setupStatus,
        `Controlo ${view.side} em uso por ${view.displayName || 'outro jogador'}. Ao entrar, o aparelho ligado precisa liberar.`,
        '',
      );
      schedulePoll(8000);
      return;
    }

    showOnly('setup');
    schedulePoll(8000);
  } catch {
    setStatus(els.setupStatus, 'Sem conexão com o servidor.', 'error');
  }
}

async function claim(e) {
  e.preventDefault();
  if (busy) return;
  busy = true;
  setStatus(els.setupStatus, 'Salvando…');
  try {
    const res = await fetch(`${API_URL}/api/controls/${token}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: els.playerName.value.trim(),
        color: els.playerColor.value,
      }),
    });
    if (res.status === 410) {
      setStatus(els.setupStatus, 'Este horário acabou. Escaneie o QR novo na TV.', 'error');
      return;
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setStatus(els.setupStatus, err.message || 'Não deu para salvar', 'error');
      return;
    }
    const data = await res.json();

    if (data.pendingApproval && data.pendingClaimId) {
      writePending({
        id: data.pendingClaimId,
        name: data.pendingClaim?.name || els.playerName.value.trim(),
        color: data.pendingClaim?.color || els.playerColor.value,
      });
      waitingApproval = true;
      myPendingClaimId = data.pendingClaimId;
      showOnly('waiting');
      els.waitingText.textContent =
        data.message || 'Aguardando o aparelho ligado liberar o controlo…';
      setStatus(els.waitingStatus, 'Não feche esta página.', '');
      schedulePoll(2000);
      return;
    }

    enterPad(
      {
        side: data.side,
        courtName: data.snapshot?.courtName || els.setupSubtitle.textContent.split('.')[0],
        snapshot: data.snapshot,
      },
      data.displayName,
      data.color,
      data.claimEpoch,
      data.claimKey,
    );
    setStatus(els.status, 'Pronto para marcar pontos', 'ok');
  } catch {
    setStatus(els.setupStatus, 'Sem rede', 'error');
  } finally {
    busy = false;
  }
}

async function disconnectSelf() {
  if (busy || !claimed || claimEpoch == null) return;
  busy = true;
  try {
    const res = await fetch(`${API_URL}/api/controls/${token}/disconnect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimEpoch, claimKey }),
    });
    if (res.status === 409 || res.status === 410) {
      kickDisconnected('Este aparelho já não está ligado ao controlo.');
      return;
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setStatus(els.status, err.message || 'Não foi possível desconectar', 'error');
      return;
    }
    kickDisconnected('Você saiu do controlo. Outra pessoa pode escanear o QR na TV.');
    setStatus(els.setupStatus, 'Desconectado. Escaneie de novo quando for sua vez.', 'ok');
  } catch {
    setStatus(els.status, 'Sem rede', 'error');
  } finally {
    busy = false;
  }
}

async function postTransfer(pathName) {
  if (busy || !claimed || claimEpoch == null) return;
  busy = true;
  try {
    const res = await fetch(`${API_URL}/api/controls/${token}/${pathName}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimEpoch, claimKey }),
    });
    if (res.status === 409 || res.status === 410) {
      kickDisconnected('Este aparelho foi desligado do controlo.');
      return;
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setStatus(els.status, err.message || 'Não foi possível', 'error');
      return;
    }
    const data = await res.json();
    if (pathName === 'approve-transfer') {
      // Titular liberou — sai do pad
      kickDisconnected(
        `Você liberou o controlo${data.displayName ? ` para ${data.displayName}` : ''}.`,
      );
      setStatus(els.setupStatus, 'Controlo liberado. Este aparelho saiu.', 'ok');
      return;
    }
    els.transferBanner.classList.add('hidden');
    setStatus(els.status, 'Pedido recusado', 'ok');
    await load();
  } catch {
    setStatus(els.status, 'Sem rede', 'error');
  } finally {
    busy = false;
  }
}

async function post(pathName, body) {
  if (busy || !claimed) return;
  busy = true;
  disableAll(true);
  try {
    const idem = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const res = await fetch(`${API_URL}/api/controls/${token}/${pathName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idem,
      },
      body: JSON.stringify({ ...(body || {}), claimEpoch, claimKey }),
    });
    if (res.status === 410) {
      kickDisconnected('Este horário acabou. Escaneie o QR novo na TV.');
      return;
    }
    if (res.status === 409) {
      const err = await res.json().catch(() => ({}));
      kickDisconnected(
        err.message ||
          `O controlo ${side || ''} foi assumido por outro dispositivo. Este aparelho foi desligado.`,
      );
      return;
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setStatus(els.status, err.message || 'Não deu para aplicar', 'error');
      return;
    }
    const data = await res.json();
    if (data.snapshot) {
      render({
        side,
        courtName: currentCourtName,
        displayName,
        color: playerColor,
        claimed: true,
        claimEpoch,
        snapshot: data.snapshot,
        pendingClaim: null,
      });
    } else {
      await load();
    }
    if (pathName === 'reset') {
      setStatus(
        els.status,
        data.reset ? 'Placar zerado' : 'Espere o outro lado apertar Reset ( +/− cancela )',
        'ok',
      );
    } else {
      setStatus(els.status, 'Ponto atualizado', 'ok');
    }
  } catch {
    setStatus(els.status, 'Sem rede', 'error');
  } finally {
    busy = false;
    if (claimed) disableAll(false);
  }
}

els.plus.addEventListener('click', () => post('score', { action: 'plus' }));
els.minus.addEventListener('click', () => post('score', { action: 'minus' }));
els.reset.addEventListener('click', () => post('reset', {}));
els.claimForm.addEventListener('submit', claim);
els.btnApprove?.addEventListener('click', () => postTransfer('approve-transfer'));
els.btnDeny?.addEventListener('click', () => postTransfer('deny-transfer'));
els.btnDisconnect?.addEventListener('click', () => disconnectSelf());
els.btnCancelWait?.addEventListener('click', () => {
  clearPending();
  showOnly('setup');
  setStatus(els.setupStatus, 'Pedido cancelado neste aparelho.', '');
  schedulePoll(8000);
});

if (!window.__arenasport_control_boot) {
  window.__arenasport_control_boot = true;
  buildColorGrid();
  const p = readPending();
  if (p?.id) {
    myPendingClaimId = p.id;
    waitingApproval = true;
  }
  load();
  schedulePoll(4000);
}
