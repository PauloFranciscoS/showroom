'use client';

import { useEffect, useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import { IS_SIGNAGE } from '@/lib/brand';
import type { AuditLog, SettingsTabProps } from './types';

const ARENA_ONLY_ENTITIES = new Set(['Booking', 'CourtSession', 'Court', 'GameType']);

const ENTITY_OPTIONS: { value: string; label: string }[] = [
  { value: 'User', label: 'Utilizador' },
  { value: 'Booking', label: 'Reserva' },
  { value: 'CourtSession', label: 'Sessão de quadra' },
  { value: 'Court', label: 'Quadra' },
  { value: 'GameType', label: 'Tipo de jogo' },
  { value: 'MediaAsset', label: 'Mídia' },
  { value: 'Playlist', label: 'Playlist' },
  { value: 'DisplayScreen', label: 'TV de divulgação' },
  { value: 'ContentSchedule', label: 'Agendamento' },
  { value: 'Unit', label: 'Unidade' },
  { value: 'Establishment', label: 'Estabelecimento' },
];

const entityOptions = IS_SIGNAGE
  ? ENTITY_OPTIONS.filter((o) => !ARENA_ONLY_ENTITIES.has(o.value))
  : ENTITY_OPTIONS;

const ENTITY_LABELS = Object.fromEntries(ENTITY_OPTIONS.map((o) => [o.value, o.label]));

function entityLabel(entityType: string) {
  return ENTITY_LABELS[entityType] || entityType;
}

export function AuditoriaTab({ active, reportError }: SettingsTabProps) {
  const feedback = useSaveFeedback();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [auditEntityType, setAuditEntityType] = useState('');

  async function loadAuditLogs(entityType?: string) {
    const q = new URLSearchParams({ take: '80' });
    if (entityType) q.set('entityType', entityType);
    setLogs(await api<AuditLog[]>(`/audit-logs?${q.toString()}`));
  }

  useEffect(() => {
    if (!active) return;
    loadAuditLogs(auditEntityType || undefined).catch(() => setLogs([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  if (!active) return null;

  return (
    <section className="panel" style={{ marginTop: 12 }} id="auditoria">
      <div className="panel-head">
        <h2>Registo de auditoria</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="input"
            style={{ width: 'auto', minWidth: 160 }}
            value={auditEntityType}
            onChange={async (e) => {
              const v = e.target.value;
              setAuditEntityType(v);
              try {
                await loadAuditLogs(v || undefined);
              } catch (err) {
                reportError(err);
              }
            }}
          >
            <option value="">Todas as entidades</option>
            {entityOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            className="btn secondary btn-sm"
            type="button"
            onClick={async () => {
              try {
                await loadAuditLogs(auditEntityType || undefined);
                feedback.success('Auditoria atualizada');
              } catch (e) {
                reportError(e);
              }
            }}
          >
            Atualizar
          </button>
        </div>
      </div>
      <div className="panel-body">
        {logs.length === 0 ? (
          <p className="muted" style={{ padding: 14 }}>
            Ainda sem eventos.
          </p>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Ação</th>
                <th>Entidade</th>
                <th>Resumo</th>
                <th>Quem</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="mono" style={{ fontSize: 12 }}>
                    {new Date(l.createdAt).toLocaleString('pt-BR')}
                  </td>
                  <td>{l.action}</td>
                  <td>{entityLabel(l.entityType)}</td>
                  <td>{l.summary}</td>
                  <td className="muted">{l.actorEmail || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
