'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { fetchMe, type Me } from '@/lib/me';
import { startVisibleInterval } from '@/lib/poll';
import type { DeviceStatusSummary, DeviceSyncStatus, LicenseInfo } from '@arenasport/shared';

type UnitRow = { id: string; name: string; deviceCount?: number };

function statusBadgeClass(status: DeviceSyncStatus) {
  if (status === 'active') return 'badge active';
  if (status === 'desynced') return 'badge paused';
  return 'badge offline';
}

function statusLabel(status: DeviceSyncStatus) {
  if (status === 'active') return 'Ativa';
  if (status === 'desynced') return 'Desincronizada';
  return 'Offline';
}

function formatLastSeen(value: string | null) {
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

const EMPTY: DeviceStatusSummary = { total: 0, active: 0, offline: 0, desynced: 0, devices: [] };

export function SignageDashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [summary, setSummary] = useState<DeviceStatusSummary>(EMPTY);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [license, setLicense] = useState<LicenseInfo | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const [status, unitList, lic, profile] = await Promise.all([
      api<DeviceStatusSummary>('/displays/status'),
      api<UnitRow[]>('/units'),
      api<LicenseInfo>('/license'),
      fetchMe(),
    ]);
    setSummary(status);
    setUnits(unitList);
    setLicense(lic);
    setMe(profile);
    setLastSync(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
    return startVisibleInterval(() => {
      load().catch(() => undefined);
    }, 30_000);
  }, [load]);

  const unitsAtLimit = useMemo(
    () => (license ? license.usage.units >= license.maxUnits : false),
    [license],
  );

  return (
    <AppShell
      establishmentName={me?.establishment.name}
      userName={me?.name}
      subtitle="Status das TVs"
    >
      <div className="kpi-grid kpi-grid-5">
        <div className="kpi">
          <p className="kpi-label">TVs</p>
          <p className="kpi-value mono">{loading ? '—' : summary.total}</p>
        </div>
        <div className="kpi ok">
          <p className="kpi-label">TVs Ativas</p>
          <p className="kpi-value mono">{loading ? '—' : summary.active}</p>
        </div>
        <div className={`kpi ${summary.offline > 0 ? 'danger' : ''}`}>
          <p className="kpi-label">TVs Offline</p>
          <p className="kpi-value mono">{loading ? '—' : summary.offline}</p>
        </div>
        <div className={`kpi ${summary.desynced > 0 ? 'danger' : ''}`}>
          <p className="kpi-label">TVs Desincronizadas</p>
          <p className="kpi-value mono">{loading ? '—' : summary.desynced}</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Unidades</p>
          <p className="kpi-value mono">
            {loading || !license ? '—' : `${license.usage.units}/${license.maxUnits}`}
          </p>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}

      <div className="toolbar">
        <div className="toolbar-left">
          <Link className="btn secondary btn-sm" href="/cadastros/units">
            Unidades
          </Link>
          <Link className="btn secondary btn-sm" href="/cadastros/displays">
            TVs de divulgação
          </Link>
          <Link className="btn secondary btn-sm" href="/agendamento">
            Agendamento
          </Link>
        </div>
        <div className="toolbar-right">
          <span className="muted mono" style={{ fontSize: '0.8rem' }}>
            Atualizado{' '}
            {lastSync
              ? lastSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
              : 'agora'}
          </span>
          <button className="btn secondary btn-sm" type="button" onClick={() => load()}>
            Atualizar
          </button>
        </div>
      </div>

      {license && unitsAtLimit ? (
        <p className="muted" style={{ margin: '0 0 8px' }}>
          Plano <strong>{license.plan}</strong>: {license.usage.units}/{license.maxUnits} unidades em
          uso (limite atingido). Até {license.maxDevicesPerUnit} dispositivos por unidade.
        </p>
      ) : null}

      <div className="split-erp">
        <section className="panel">
          <div className="panel-head">
            <h2>TVs ({summary.devices.length})</h2>
          </div>
          <div className="panel-body">
            {loading ? (
              <div style={{ padding: 14, display: 'grid', gap: 10 }}>
                <div className="skeleton" />
                <div className="skeleton" style={{ width: '70%' }} />
              </div>
            ) : summary.devices.length === 0 ? (
              <p className="muted" style={{ padding: 14 }}>
                Nenhuma TV cadastrada. Cadastre em Cadastros → TVs de divulgação.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>TV</th>
                      <th>Unidade</th>
                      <th>Status</th>
                      <th>Vínculo</th>
                      <th>Último sinal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.devices.map((d) => (
                      <tr key={d.id}>
                        <td style={{ fontWeight: 650 }}>{d.name}</td>
                        <td>{d.unitName || <span className="muted">Sem unidade</span>}</td>
                        <td>
                          <span className={statusBadgeClass(d.status)}>{statusLabel(d.status)}</span>
                        </td>
                        <td className="mono">{d.paired ? 'Vinculada' : 'Sem TV'}</td>
                        <td className="mono">{formatLastSeen(d.lastSeenAt)}</td>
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
              <h2>Unidades</h2>
              <span className="muted mono">{units.length}</span>
            </div>
            <div className="panel-body">
              {units.length === 0 ? (
                <p className="muted" style={{ padding: 14 }}>
                  Nenhuma unidade. Cadastre em Cadastros → Unidades.
                </p>
              ) : (
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Unidade</th>
                      <th style={{ textAlign: 'right' }}>Dispositivos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {units.map((u) => (
                      <tr key={u.id}>
                        <td style={{ fontWeight: 650 }}>{u.name}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {u.deviceCount ?? 0}
                          {license ? ` / ${license.maxDevicesPerUnit}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
