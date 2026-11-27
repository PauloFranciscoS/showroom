'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { fetchMe, type Me } from '@/lib/me';
import { startVisibleInterval } from '@/lib/poll';
import type { DeviceStatusSummary, DeviceSyncStatus, LicenseInfo } from '@arenasport/shared';

type UnitRow = { id: string; name: string; deviceCount?: number };
type MediaRow = { id: string; filename: string; mimeType: string; createdAt?: string };
type PlaylistRow = { id: string; name: string; items?: unknown; isDefault?: boolean };

/** Rótulo curto do tipo de mídia, a partir do mime. */
function mediaKind(mimeType: string) {
  if (mimeType.startsWith('video/')) return 'Vídeo';
  if (mimeType.startsWith('image/')) return 'Imagem';
  if (mimeType.startsWith('audio/')) return 'Áudio';
  return 'Arquivo';
}

/** Data curta de envio. O schema não guarda tamanho do arquivo. */
function formatDay(value?: string) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function countItems(raw: unknown) {
  return Array.isArray(raw) ? raw.length : 0;
}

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
  const [media, setMedia] = useState<MediaRow[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRow[]>([]);
  const [license, setLicense] = useState<LicenseInfo | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const [status, unitList, mediaList, playlistList, lic, profile] = await Promise.all([
      api<DeviceStatusSummary>('/displays/status'),
      api<UnitRow[]>('/units'),
      api<MediaRow[]>('/media'),
      api<PlaylistRow[]>('/playlists'),
      api<LicenseInfo>('/license'),
      fetchMe(),
    ]);
    setSummary(status);
    setUnits(unitList);
    setMedia(mediaList);
    setPlaylists(playlistList);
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
      {/* Indicadores na ordem do protótipo do produto. */}
      <div className="kpi-grid kpi-grid-5">
        <Link className="kpi brand" href="/cadastros/media?tab=library">
          <p className="kpi-label">Total de Mídias</p>
          <p className="kpi-value mono">{loading ? '—' : media.length}</p>
        </Link>
        <Link className="kpi brand" href="/cadastros/playlists">
          <p className="kpi-label">Playlists Ativas</p>
          <p className="kpi-value mono">{loading ? '—' : playlists.length}</p>
        </Link>
        <Link className="kpi brand ok" href="/cadastros/displays">
          <p className="kpi-label">Telas Online</p>
          <p className="kpi-value mono">
            {loading ? '—' : `${summary.active}/${summary.total}`}
          </p>
        </Link>
        <div className={`kpi brand ${summary.offline + summary.desynced > 0 ? 'danger' : ''}`}>
          <p className="kpi-label">Telas com Alerta</p>
          <p className="kpi-value mono">
            {loading ? '—' : summary.offline + summary.desynced}
          </p>
        </div>
        <div className="kpi brand">
          <p className="kpi-label">Unidades</p>
          <p className="kpi-value mono">
            {loading || !license ? '—' : `${license.usage.units}/${license.maxUnits}`}
          </p>
        </div>
      </div>

      {error ? <p className="error">{error}</p> : null}

      <div className="toolbar">
        <div className="toolbar-left">
          <Link className="btn btn-sm" href="/cadastros/media?tab=library">
            Nova mídia
          </Link>
          <Link className="btn secondary btn-sm" href="/cadastros/playlists">
            Playlists
          </Link>
          <Link className="btn secondary btn-sm" href="/cadastros/displays">
            Telas
          </Link>
          <Link className="btn secondary btn-sm" href="/agendamento">
            Agendamentos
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
            <h2>Status das Telas ({summary.devices.length})</h2>
          </div>
          <div className="panel-body">
            {loading ? (
              <div style={{ padding: 14, display: 'grid', gap: 10 }}>
                <div className="skeleton" />
                <div className="skeleton" style={{ width: '70%' }} />
              </div>
            ) : summary.devices.length === 0 ? (
              <p className="muted" style={{ padding: 14 }}>
                Nenhuma tela cadastrada. Cadastre em <Link href="/cadastros/displays">Telas</Link>.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Tela</th>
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
                        <td className="mono">{d.paired ? 'Vinculada' : 'Sem vínculo'}</td>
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
              <h2>Gerenciamento de Mídias</h2>
              <Link className="btn secondary btn-sm" href="/cadastros/media?tab=library">
                Abrir
              </Link>
            </div>
            <div className="panel-body">
              {loading ? (
                <div style={{ padding: 14, display: 'grid', gap: 10 }}>
                  <div className="skeleton" />
                  <div className="skeleton" style={{ width: '60%' }} />
                </div>
              ) : media.length === 0 ? (
                <p className="muted" style={{ padding: 14 }}>
                  Nenhuma mídia. Envie arquivos em{' '}
                  <Link href="/cadastros/media?tab=library">Mídias</Link>.
                </p>
              ) : (
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Tipo</th>
                      <th style={{ textAlign: 'right' }}>Enviada</th>
                    </tr>
                  </thead>
                  <tbody>
                    {media.slice(0, 5).map((m) => (
                      <tr key={m.id}>
                        <td style={{ fontWeight: 650 }}>{m.filename}</td>
                        <td>{mediaKind(m.mimeType)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {formatDay(m.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Playlists Recentes</h2>
              <Link className="btn secondary btn-sm" href="/cadastros/playlists">
                Abrir
              </Link>
            </div>
            <div className="panel-body">
              {playlists.length === 0 ? (
                <p className="muted" style={{ padding: 14 }}>
                  Nenhuma playlist. Crie em <Link href="/cadastros/playlists">Playlists</Link>.
                </p>
              ) : (
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Playlist</th>
                      <th style={{ textAlign: 'right' }}>Itens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {playlists.slice(0, 5).map((p) => (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 650 }}>
                          {p.name}
                          {p.isDefault ? <span className="badge active">Padrão</span> : null}
                        </td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {countItems(p.items)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Unidades</h2>
              <span className="muted mono">{units.length}</span>
            </div>
            <div className="panel-body">
              {units.length === 0 ? (
                <p className="muted" style={{ padding: 14 }}>
                  Nenhuma unidade. Cadastre em <Link href="/cadastros/units">Unidades</Link>.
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
