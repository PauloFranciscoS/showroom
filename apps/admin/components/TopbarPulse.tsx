'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { firstNameFrom } from '@/lib/court-alerts';
import { startVisibleInterval } from '@/lib/poll';
import { useCourtEvents } from '@/lib/realtime';

type Pulse = {
  alertCount: number;
  alerts: Array<{ id: string; title: string; detail: string; tone: 'warn' | 'danger' }>;
  guest: {
    firstName: string;
    courtName: string;
    kind: 'now' | 'next';
    startsAt?: string;
  } | null;
};

type Props = {
  userLabel: string;
  userRoleLabel: string;
};

function formatGuestTime(iso?: string) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function TopbarPulse({ userLabel, userRoleLabel }: Props) {
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [open, setOpen] = useState(false);
  const [clock, setClock] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<Pulse>('/courts/pulse');
      setPulse(data);
    } catch {
      setPulse(null);
    }
  }, []);

  useEffect(() => {
    load();
    // Avisos (reserva próxima, horário a terminar) também dependem do relógio: reserva de 60 s.
    return startVisibleInterval(() => {
      load().catch(() => undefined);
    }, 60_000);
  }, [load]);

  useCourtEvents(() => {
    load().catch(() => undefined);
  });

  useEffect(() => {
    const tick = () => {
      setClock(
        new Date().toLocaleString('pt-BR', {
          weekday: 'short',
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
    };
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const count = pulse?.alertCount ?? 0;
  const guest = pulse?.guest;
  const meFirst = firstNameFrom(userLabel) || userLabel;

  let guestLine: string | null = null;
  if (guest) {
    const t = formatGuestTime(guest.startsAt);
    const timePart = t ? `${t} · ` : '';
    const courtPart = ` · ${guest.courtName}`;
    if (guest.kind === 'now') {
      guestLine = `${timePart}${guest.firstName}${courtPart}`;
    } else {
      guestLine = `${timePart}${guest.firstName}${courtPart}`;
    }
  }

  return (
    <div className="erp-topbar-end">
      <div className="erp-user-chip" title={userLabel}>
        <span className="erp-user-avatar" aria-hidden>
          {(meFirst.charAt(0) || '?').toUpperCase()}
        </span>
        <span className="erp-topbar-user">
          <strong>{meFirst}</strong>
          <span className="muted">{userRoleLabel}</span>
        </span>
      </div>
      <div className="erp-notify-wrap" ref={panelRef}>
        <button
          type="button"
          className="erp-notify-btn"
          aria-expanded={open}
          aria-label={count ? `${count} alertas` : 'Alertas'}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="erp-bell" aria-hidden />
          {count > 0 ? <span className="erp-notify-badge">{count > 9 ? '9+' : count}</span> : null}
        </button>
        {open ? (
          <div className="erp-notify-panel" role="dialog" aria-label="Alertas">
            <div className="erp-notify-head">
              <strong>Alertas</strong>
              <Link href="/dashboard" className="btn secondary btn-sm" onClick={() => setOpen(false)}>
                Ver operação
              </Link>
            </div>
            {(pulse?.alerts.length ?? 0) === 0 ? (
              <p className="muted" style={{ margin: 0, padding: '12px 14px', fontSize: '0.9rem' }}>
                Nenhum alerta de TV neste momento.
              </p>
            ) : (
              <ul className="erp-notify-list">
                {pulse?.alerts.map((a) => (
                  <li key={a.id} className={a.tone === 'danger' ? 'tone-danger' : 'tone-warn'}>
                    <strong>{a.title}</strong>
                    <span>{a.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>
      <div className="erp-topbar-schedule" title={guest ? 'Reserva em destaque' : undefined}>
        {guestLine ? (
          <span className="erp-topbar-guest">
            <span className="erp-live-dot" aria-hidden />
            {guestLine}
          </span>
        ) : null}
        <span className="muted mono erp-clock">{clock}</span>
      </div>
    </div>
  );
}
