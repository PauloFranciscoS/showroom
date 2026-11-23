'use client';

import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';

/**
 * Tempo real do painel: um socket por separador, na sala `est:{id}` do estabelecimento.
 * A autenticação usa o cookie de sessão HttpOnly enviado no handshake (mesmo site).
 * Em produção o socket é same-origin (gateway /socket.io); em dev usa NEXT_PUBLIC_WS_URL.
 */
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || undefined;

type Listener = (e: { courtId: string; event: string }) => void;

let socket: Socket | null = null;
const listeners = new Set<Listener>();

function ensureSocket(): Socket {
  if (socket) return socket;
  socket = io(WS_URL, {
    transports: ['websocket', 'polling'],
    withCredentials: true,
    reconnectionDelayMax: 10_000,
  });
  socket.on('connect', () => {
    socket?.emit('admin:join', {}, (ack?: { ok?: boolean }) => {
      // Sem sessão válida: fica só o polling de reserva (sem tempo real), mas fica registado.
      if (!ack?.ok) console.warn('[realtime] admin:join recusado — painel sem tempo real');
    });
  });
  socket.on('admin:court-changed', (e: { courtId: string; event: string }) => {
    for (const l of listeners) l(e);
  });
  return socket;
}

/** Fecha o socket (logout / troca de conta): o próximo uso abre um novo, com a sessão nova. */
export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}

/**
 * Chama `onChange` quando uma quadra do estabelecimento muda (placar, sessão, controlos…),
 * com debounce para não disparar várias recargas seguidas. `courtId` opcional filtra uma quadra.
 */
export function useCourtEvents(onChange: () => void, courtId?: string, debounceMs = 400) {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    ensureSocket();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const listener: Listener = (e) => {
      if (courtId && e.courtId !== courtId) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => cb.current(), debounceMs);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (timer) clearTimeout(timer);
    };
  }, [courtId, debounceMs]);
}
