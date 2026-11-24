'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { fetchMe, type Me } from '@/lib/me';
import { buildCourtAlerts } from '@/lib/court-alerts';
import { startVisibleInterval } from '@/lib/poll';
import { useCourtEvents } from '@/lib/realtime';
import { IS_SIGNAGE } from '@/lib/brand';
import { SignageDashboard } from '@/components/SignageDashboard';

type Court = {
  id: string;
  name: string;
  status: string;
  tvDevice?: { connectionStatus: string; lastSeenAt?: string | null } | null;
  defaultGameType?: { name: string } | null;
  sessions?: Array<{ status: string; endsAt?: string | null; durationMin?: number }>;
};

type StatusFilter = 'all' | 'idle' | 'active' | 'paused';
type TvFilter = 'all' | 'online' | 'offline' | 'none';

function statusLabel(status: string) {
  if (status === 'active') return 'Em jogo';
  if (status === 'paused') return 'Pausada';
  return 'Livre';
}

function formatLastSeen(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sessionLabel(court: Court) {
  const session = court.sessions?.find((s) => s.status === 'active' || s.status === 'paused');
  if (!session) return 'Sem horário';
  if (session.status === 'paused') return 'Pausado';
  if (session.endsAt) {
    return `Até ${new Date(session.endsAt).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
  return 'Ativo';
}

export default function DashboardPage() {
  // Signage: dashboard de status das TVs (sem quadras). Constante de build — ramo estável.
  if (IS_SIGNAGE) {
    return <SignageDashboard />;
  }
  return <ArenaDashboard />;
}

function ArenaDashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [courts, setCourts] = useState<Court[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [tvFilter, setTvFilter] = useState<TvFilter>('all');
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const [list, profile] = await Promise.all([api<Court[]>('/courts'), fetchMe()]);
    setCourts(list);
    setMe(profile);
    setLastSync(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
    // Tempo real via socket; o intervalo fica só como reserva (socket caído).
    return startVisibleInterval(() => {
      load().catch(() => undefined);
    }, 120_000);
  }, [load]);

  useCourtEvents(() => {
    load().catch(() => undefined);
  });

  const kpis = useMemo(() => {
    const total = courts.length;
    const active = courts.filter((c) => c.status === 'active').length;
    const idle = courts.filter((c) => c.status === 'idle').length;
    const tvOnline = courts.filter((c) => c.tvDevice?.connectionStatus === 'online').length;
    const tvProblems = courts.filter(
      (c) => !c.tvDevice || c.tvDevice.connectionStatus !== 'online',
    ).length;
    return { total, active, idle, tvOnline, tvProblems };
  }, [courts]);

  const alerts = useMemo(() => buildCourtAlerts(courts).slice(0, 8), [courts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (tvFilter === 'online' && c.tvDevice?.connectionStatus !== 'online') return false;
      if (tvFilter === 'offline' && !(c.tvDevice && c.tvDevice.connectionStatus !== 'online'))
        return false;
      if (tvFilter === 'none' && c.tvDevice) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [courts, query, statusFilter, tvFilter]);

  return (
    <AppShell
      establishmentName={me?.establishment.name}
      userName={me?.name}
      subtitle="Operação das quadras"
    >
      <div className="kpi-grid kpi-grid-5">
        <div className="kpi">
          <p className="kpi-label">Quadras</p>
          <p className="kpi-value mono">{loading ? '—' : kpis.total}</p>
        </div>
        <div className="kpi ok">
          <p className="kpi-label">Em jogo</p>
          <p className="kpi-value mono">{loading ? '—' : kpis.active}</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Livres</p>
          <p className="kpi-value mono">{loading ? '—' : kpis.idle}</p>
        </div>
        <div className="kpi ok">
          <p className="kpi-label">TVs online</p>
          <p className="kpi-value mono">{loading ? '—' : kpis.tvOnline}</p>
        </div>
        <div className={`kpi ${kpis.tvProblems > 0 ? 'danger' : ''}`}>
          <p className="kpi-label">TVs para olhar</p>
          <p className="kpi-value mono">{loading ? '—' : kpis.tvProblems}</p>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}

      <div className="toolbar">
        <div className="toolbar-left">
          <Link className="btn secondary btn-sm" href="/cadastros/courts">
            Cadastro de quadras
          </Link>
          <Link className="btn secondary btn-sm" href="/agenda">
            Agenda
          </Link>
          <input
            className="input"
            placeholder="Buscar quadra"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar quadra"
          />
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filtrar situação"
          >
            <option value="all">Situação: todas</option>
            <option value="idle">Livre</option>
            <option value="active">Em jogo</option>
            <option value="paused">Pausada</option>
          </select>
          <select
            className="select"
            value={tvFilter}
            onChange={(e) => setTvFilter(e.target.value as TvFilter)}
            aria-label="Filtrar TV"
          >
            <option value="all">TV: todas</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
            <option value="none">Sem TV</option>
          </select>
        </div>
        <div className="toolbar-right">
          <span className="muted mono" style={{ fontSize: '0.8rem' }}>
            Atualizado {lastSync ? lastSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'agora'}
          </span>
          <button className="btn secondary btn-sm" type="button" onClick={() => load()}>
            Atualizar
          </button>
        </div>
      </div>

      <div className="split-erp">
        <section className="panel">
          <div className="panel-head">
            <h2>
              Lista de quadras ({filtered.length}
              {filtered.length !== courts.length ? ` de ${courts.length}` : ''})
            </h2>
          </div>
          <div className="panel-body">
            {loading ? (
              <div style={{ padding: 14, display: 'grid', gap: 10 }}>
                <div className="skeleton" />
                <div className="skeleton" style={{ width: '70%' }} />
                <div className="skeleton" style={{ width: '85%' }} />
              </div>
            ) : filtered.length === 0 ? (
              <p className="muted" style={{ padding: 14 }}>
                Nenhuma quadra com esse filtro. Se a lista está vazia, crie a primeira em Cadastros, Quadras.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Quadra</th>
                      <th>Situação</th>
                      <th>TV</th>
                      <th>Último sinal</th>
                      <th>Modalidade</th>
                      <th>Horário</th>
                      <th style={{ textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 650 }}>{c.name}</td>
                        <td>
                          <span className={`badge ${c.status}`}>{statusLabel(c.status)}</span>
                        </td>
                        <td>
                          {!c.tvDevice ? (
                            <span className="badge offline">Sem TV</span>
                          ) : (
                            <span
                              className={`badge ${
                                c.tvDevice.connectionStatus === 'online' ? 'active' : 'offline'
                              }`}
                            >
                              {c.tvDevice.connectionStatus === 'online' ? 'Online' : 'Offline'}
                            </span>
                          )}
                        </td>
                        <td className="mono">{formatLastSeen(c.tvDevice?.lastSeenAt)}</td>
                        <td>{c.defaultGameType?.name || '—'}</td>
                        <td>{sessionLabel(c)}</td>
                        <td>
                          <div className="actions">
                            <Link className="btn secondary btn-sm" href={`/courts/${c.id}`}>
                              Abrir
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <aside className="stack" style={{ gap: 12 }}>
          <section className="panel">
            <div className="panel-head">
              <h2>Alertas</h2>
              <span className="muted mono">{alerts.length}</span>
            </div>
            <div className="panel-body">
              {alerts.length === 0 ? (
                <p className="muted" style={{ padding: 14 }}>
                  Nenhuma pendência de TV.
                </p>
              ) : (
                <div className="alert-list">
                  {alerts.map((a) => (
                    <div key={a.id} className="alert-item">
                      <strong>{a.title}</strong>
                      <span className={a.tone === 'danger' ? 'error' : 'muted'}>{a.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
