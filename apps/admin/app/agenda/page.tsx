'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { formatBrPhone, isValidBrPhone, toApiPhone } from '@/lib/phone';

type Court = { id: string; name: string };

type Booking = {
  id: string;
  courtId: string;
  startsAt: string;
  endsAt: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  notes?: string | null;
  status: string;
  source: string;
  courtSessionId?: string | null;
  court: { id: string; name: string };
};

/** Dias à frente do dia selecionado a incluir na lista. */
const DAYS_AHEAD = 7;

function dayStart(d: Date) {
  const from = new Date(d);
  from.setHours(0, 0, 0, 0);
  return from;
}

function dayEnd(d: Date) {
  const to = new Date(d);
  to.setHours(23, 59, 59, 999);
  return to;
}

function addDays(d: Date, n: number) {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

function dateKey(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function statusLabel(status: string) {
  if (status === 'checked_in') return 'Check-in';
  if (status === 'cancelled') return 'Cancelada';
  if (status === 'completed') return 'Concluída';
  if (status === 'no_show') return 'Não compareceu';
  return 'Agendada';
}

function toLocalInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ensureEndAfterStart(startValue: string, endValue: string): string {
  if (!startValue) return endValue;
  const start = new Date(startValue);
  const end = endValue ? new Date(endValue) : new Date(start);
  if (Number.isNaN(start.getTime())) return endValue;
  if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
    const fixed = new Date(start);
    fixed.setHours(fixed.getHours() + 1);
    return toLocalInputValue(fixed);
  }
  return endValue;
}

function BookingActions({
  b,
  onCheckIn,
  onStart,
  onPause,
  onResume,
  onNoShow,
  onCancel,
  onTransfer,
}: {
  b: Booking;
  onCheckIn: (b: Booking) => void;
  onStart: (b: Booking) => void;
  onPause: (b: Booking) => void;
  onResume: (b: Booking) => void;
  onNoShow: (b: Booking) => void;
  onCancel: (b: Booking) => void;
  onTransfer: (b: Booking) => void;
}) {
  const open = b.status === 'scheduled' || b.status === 'checked_in';
  return (
    <div className="actions" style={{ flexWrap: 'wrap' }}>
      {b.status === 'scheduled' ? (
        <button className="btn secondary btn-sm" type="button" onClick={() => onCheckIn(b)}>
          Check-in
        </button>
      ) : null}
      {open && !b.courtSessionId ? (
        <button className="btn btn-sm" type="button" onClick={() => onStart(b)}>
          Iniciar horário
        </button>
      ) : null}
      {open && b.courtSessionId ? (
        <>
          <button className="btn secondary btn-sm" type="button" onClick={() => onPause(b)}>
            Pausar
          </button>
          <button className="btn secondary btn-sm" type="button" onClick={() => onResume(b)}>
            Retomar
          </button>
        </>
      ) : null}
      {open && !b.courtSessionId ? (
        <button className="btn secondary btn-sm" type="button" onClick={() => onTransfer(b)}>
          Transferir
        </button>
      ) : null}
      {open ? (
        <button className="btn secondary btn-sm" type="button" onClick={() => onNoShow(b)}>
          Não compareceu
        </button>
      ) : null}
      {open ? (
        <button className="btn secondary btn-sm" type="button" onClick={() => onCancel(b)}>
          Cancelar
        </button>
      ) : null}
    </div>
  );
}

function BookingsTable({
  items,
  onCheckIn,
  onStart,
  onPause,
  onResume,
  onNoShow,
  onCancel,
  onTransfer,
}: {
  items: Booking[];
  onCheckIn: (b: Booking) => void;
  onStart: (b: Booking) => void;
  onPause: (b: Booking) => void;
  onResume: (b: Booking) => void;
  onNoShow: (b: Booking) => void;
  onCancel: (b: Booking) => void;
  onTransfer: (b: Booking) => void;
}) {
  return (
    <div className="table-wrap">
      <table className="erp-table">
        <thead>
          <tr>
            <th>Horário</th>
            <th>Cliente</th>
            <th>Quadra</th>
            <th>Estado</th>
            <th style={{ textAlign: 'right' }}>Ações</th>
          </tr>
        </thead>
        <tbody>
          {items.map((b) => (
            <tr key={b.id}>
              <td className="mono">
                {new Date(b.startsAt).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {' – '}
                {new Date(b.endsAt).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </td>
              <td style={{ fontWeight: 650 }}>
                {b.customerName}
                {b.customerPhone ? (
                  <div className="muted mono" style={{ fontSize: '0.8rem' }}>
                    {formatBrPhone(b.customerPhone)}
                  </div>
                ) : null}
              </td>
              <td>{b.court.name}</td>
              <td>{statusLabel(b.status)}</td>
              <td>
                <BookingActions
                  b={b}
                  onCheckIn={onCheckIn}
                  onStart={onStart}
                  onPause={onPause}
                  onResume={onResume}
                  onNoShow={onNoShow}
                  onCancel={onCancel}
                  onTransfer={onTransfer}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AgendaPage() {
  const [day, setDay] = useState(() => new Date());
  const [courts, setCourts] = useState<Court[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [courtId, setCourtId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [notes, setNotes] = useState('');
  const [transferring, setTransferring] = useState<Booking | null>(null);
  const [transferCourtId, setTransferCourtId] = useState('');
  const [transferStartsAt, setTransferStartsAt] = useState('');
  const [transferEndsAt, setTransferEndsAt] = useState('');

  const dayLabel = useMemo(
    () => day.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }),
    [day],
  );

  const selectedKey = useMemo(() => dateKey(dayStart(day)), [day]);

  const { todayBookings, upcomingByDay } = useMemo(() => {
    const today: Booking[] = [];
    const byDay = new Map<string, Booking[]>();
    for (const b of bookings) {
      const key = dateKey(new Date(b.startsAt));
      if (key === selectedKey) {
        today.push(b);
      } else if (key > selectedKey) {
        const list = byDay.get(key) || [];
        list.push(b);
        byDay.set(key, list);
      }
    }
    const upcoming = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
    return { todayBookings: today, upcomingByDay: upcoming };
  }, [bookings, selectedKey]);

  const load = useCallback(async () => {
    const from = dayStart(day).toISOString();
    const to = dayEnd(addDays(day, DAYS_AHEAD)).toISOString();
    const [courtList, list] = await Promise.all([
      api<Court[]>('/courts'),
      api<Booking[]>(`/bookings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    ]);
    setCourts(courtList);
    setBookings(list);
    setCourtId((prev) => prev || courtList[0]?.id || '');
    setLoading(false);
  }, [day]);

  useEffect(() => {
    setLoading(true);
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
  }, [load]);

  useEffect(() => {
    const start = new Date(day);
    start.setHours(18, 0, 0, 0);
    const end = new Date(start);
    end.setHours(19, 0, 0, 0);
    setStartsAt(toLocalInputValue(start));
    setEndsAt(toLocalInputValue(end));
  }, [day]);

  function onStartsAtChange(value: string) {
    setStartsAt(value);
    setEndsAt((prev) => ensureEndAfterStart(value, prev));
  }

  function onEndsAtChange(value: string) {
    setEndsAt(ensureEndAfterStart(startsAt, value));
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (end.getTime() <= start.getTime()) {
      setError('O horário de fim deve ser depois do início');
      return;
    }
    if (!isValidBrPhone(customerPhone)) {
      setError('Informe um telefone válido com DDD, ex.: (11) 98765-4321');
      return;
    }
    setSaving(true);
    try {
      await api('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          courtId,
          customerName,
          customerPhone: toApiPhone(customerPhone),
          customerEmail: customerEmail.trim() || undefined,
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          notes: notes || undefined,
        }),
      });
      setMsg('Reserva criada (lembrete 24h enfileirado se houver telefone/e-mail)');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerEmail('');
      setNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar');
    } finally {
      setSaving(false);
    }
  }

  async function cancel(b: Booking) {
    if (!confirm(`Cancelar reserva de ${b.customerName}?`)) return;
    setError('');
    setMsg('');
    try {
      await api(`/bookings/${b.id}`, { method: 'DELETE' });
      setMsg('Reserva cancelada');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cancelar');
    }
  }

  async function checkIn(b: Booking) {
    setError('');
    setMsg('');
    try {
      await api(`/bookings/${b.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'checked_in' }),
      });
      setMsg('Check-in registado');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro no check-in');
    }
  }

  async function startSession(b: Booking) {
    setError('');
    setMsg('');
    try {
      await api(`/bookings/${b.id}/start-session`, { method: 'POST' });
      setMsg('Horário iniciado na quadra');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao iniciar horário');
    }
  }

  async function pauseSession(b: Booking) {
    setError('');
    setMsg('');
    try {
      await api(`/bookings/${b.id}/pause-session`, { method: 'POST' });
      setMsg('Horário pausado');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao pausar');
    }
  }

  async function resumeSession(b: Booking) {
    setError('');
    setMsg('');
    try {
      await api(`/bookings/${b.id}/resume-session`, { method: 'POST' });
      setMsg('Horário retomado');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao retomar');
    }
  }

  async function noShow(b: Booking) {
    if (!confirm(`Marcar «${b.customerName}» como não compareceu? A quadra fica livre.`)) return;
    setError('');
    setMsg('');
    try {
      await api(`/bookings/${b.id}/no-show`, { method: 'POST' });
      setMsg('Marcado como não compareceu');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro');
    }
  }

  function openTransfer(b: Booking) {
    setTransferring(b);
    setTransferCourtId(b.courtId);
    setTransferStartsAt(toLocalInputValue(new Date(b.startsAt)));
    setTransferEndsAt(toLocalInputValue(new Date(b.endsAt)));
  }

  async function confirmTransfer(e: FormEvent) {
    e.preventDefault();
    if (!transferring) return;
    setError('');
    setMsg('');
    try {
      await api(`/bookings/${transferring.id}/transfer`, {
        method: 'POST',
        body: JSON.stringify({
          courtId: transferCourtId,
          startsAt: new Date(transferStartsAt).toISOString(),
          endsAt: new Date(transferEndsAt).toISOString(),
        }),
      });
      setMsg('Horário transferido');
      setTransferring(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao transferir');
    }
  }

  function shiftDay(delta: number) {
    const next = new Date(day);
    next.setDate(next.getDate() + delta);
    setDay(next);
  }

  return (
    <AppShell subtitle="Agenda">
      <div className="toolbar">
        <div className="toolbar-left">
          <button className="btn secondary btn-sm" type="button" onClick={() => shiftDay(-1)}>
            Dia anterior
          </button>
          <button className="btn secondary btn-sm" type="button" onClick={() => setDay(new Date())}>
            Hoje
          </button>
          <button className="btn secondary btn-sm" type="button" onClick={() => shiftDay(1)}>
            Próximo dia
          </button>
          <strong style={{ textTransform: 'capitalize' }}>{dayLabel}</strong>
        </div>
        <div className="toolbar-right">
          <button className="btn secondary btn-sm" type="button" onClick={() => load()}>
            Atualizar
          </button>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}
      {msg ? <p className="success">{msg}</p> : null}

      {transferring ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Transferir — {transferring.customerName}</h2>
            <button
              className="btn secondary btn-sm"
              type="button"
              onClick={() => setTransferring(null)}
            >
              Fechar
            </button>
          </div>
          <div className="panel-body pad">
            <form className="stack" onSubmit={confirmTransfer} style={{ gap: 12, maxWidth: 480 }}>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Quadra</span>
                <select
                  className="input"
                  value={transferCourtId}
                  onChange={(e) => setTransferCourtId(e.target.value)}
                  required
                >
                  {courts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Novo início</span>
                <input
                  className="input"
                  type="datetime-local"
                  value={transferStartsAt}
                  onChange={(e) => {
                    setTransferStartsAt(e.target.value);
                    setTransferEndsAt((prev) => ensureEndAfterStart(e.target.value, prev));
                  }}
                  required
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Novo fim</span>
                <input
                  className="input"
                  type="datetime-local"
                  value={transferEndsAt}
                  min={transferStartsAt || undefined}
                  onChange={(e) =>
                    setTransferEndsAt(ensureEndAfterStart(transferStartsAt, e.target.value))
                  }
                  required
                />
              </label>
              <button className="btn" type="submit">
                Confirmar transferência
              </button>
            </form>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>Nova reserva</h2>
        </div>
        <div className="panel-body pad">
          <form className="stack" onSubmit={onCreate} style={{ gap: 12, maxWidth: 560 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Quadra</span>
              <select
                className="input"
                value={courtId}
                onChange={(e) => setCourtId(e.target.value)}
                required
              >
                {courts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Cliente</span>
              <input
                className="input"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                minLength={2}
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Telefone WhatsApp</span>
              <input
                className="input mono"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(formatBrPhone(e.target.value))}
                placeholder="(11) 98765-4321"
                inputMode="tel"
                autoComplete="tel"
                required
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">E-mail (opcional)</span>
              <input
                className="input"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
              />
            </label>
            <div className="row" style={{ gap: 12 }}>
              <label className="stack" style={{ gap: 4, flex: 1 }}>
                <span className="muted">Início</span>
                <input
                  className="input"
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => onStartsAtChange(e.target.value)}
                  required
                />
              </label>
              <label className="stack" style={{ gap: 4, flex: 1 }}>
                <span className="muted">Fim</span>
                <input
                  className="input"
                  type="datetime-local"
                  value={endsAt}
                  min={startsAt || undefined}
                  onChange={(e) => onEndsAtChange(e.target.value)}
                  required
                />
              </label>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
              O horário de fim não pode ser anterior ao início.
            </p>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Notas</span>
              <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <button className="btn" type="submit" disabled={saving || !courtId}>
              {saving ? 'A guardar…' : 'Criar reserva'}
            </button>
          </form>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Reservas do dia ({todayBookings.length})</h2>
        </div>
        <div className="panel-body">
          {loading ? (
            <p className="muted" style={{ padding: 14 }}>
              A carregar…
            </p>
          ) : todayBookings.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Nenhuma reserva neste dia.
            </p>
          ) : (
            <BookingsTable
              items={todayBookings}
              onCheckIn={checkIn}
              onStart={startSession}
              onPause={pauseSession}
              onResume={resumeSession}
              onNoShow={noShow}
              onCancel={cancel}
              onTransfer={openTransfer}
            />
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Dias seguintes (até {DAYS_AHEAD} dias)</h2>
        </div>
        <div className="panel-body">
          {loading ? (
            <p className="muted" style={{ padding: 14 }}>
              A carregar…
            </p>
          ) : upcomingByDay.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Nenhuma reserva nos próximos {DAYS_AHEAD} dias.
            </p>
          ) : (
            upcomingByDay.map(([key, items]) => {
              const d = new Date(`${key}T12:00:00`);
              const label = d.toLocaleDateString('pt-BR', {
                weekday: 'long',
                day: '2-digit',
                month: 'long',
              });
              return (
                <div key={key} style={{ marginBottom: 16 }}>
                  <p
                    style={{
                      margin: '0',
                      padding: '12px 14px 6px',
                      fontWeight: 650,
                      textTransform: 'capitalize',
                    }}
                  >
                    {label}{' '}
                    <span className="muted" style={{ fontWeight: 500 }}>
                      ({items.length})
                    </span>
                  </p>
                  <BookingsTable
                    items={items}
                    onCheckIn={checkIn}
                    onStart={startSession}
                    onPause={pauseSession}
                    onResume={resumeSession}
                    onNoShow={noShow}
                    onCancel={cancel}
                    onTransfer={openTransfer}
                  />
                </div>
              );
            })
          )}
        </div>
      </section>
    </AppShell>
  );
}
