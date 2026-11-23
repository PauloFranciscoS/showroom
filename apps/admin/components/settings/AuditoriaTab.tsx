'use client';

import { useEffect, useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import type { AuditLog, SettingsTabProps } from './types';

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
            <option value="User">User</option>
            <option value="Booking">Booking</option>
            <option value="CourtSession">CourtSession</option>
            <option value="Court">Court</option>
            <option value="GameType">GameType</option>
            <option value="MediaAsset">MediaAsset</option>
            <option value="DisplayScreen">DisplayScreen</option>
            <option value="Establishment">Establishment</option>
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
                  <td className="mono">{l.entityType}</td>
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
