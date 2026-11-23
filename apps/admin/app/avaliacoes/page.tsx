'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';

type FeedbackList = {
  averages: { environment: number | null; system: number | null; count: number };
  items: Array<{
    id: string;
    environmentScore: number | null;
    systemScore: number | null;
    comment: string | null;
    submittedAt: string | null;
    booking: {
      customerName: string;
      startsAt: string;
      court: { name: string };
    };
  }>;
};

export default function AvaliacoesPage() {
  const [data, setData] = useState<FeedbackList | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<FeedbackList>('/feedbacks')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <AppShell subtitle="Avaliações">
      {error ? <p className="error">{error}</p> : null}
      <div className="kpi-grid kpi-grid-5" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="kpi">
          <p className="kpi-label">Respostas</p>
          <p className="kpi-value mono">{data?.averages.count ?? '—'}</p>
        </div>
        <div className="kpi ok">
          <p className="kpi-label">Média ambiente</p>
          <p className="kpi-value mono">{data?.averages.environment ?? '—'}</p>
        </div>
        <div className="kpi ok">
          <p className="kpi-label">Média sistema</p>
          <p className="kpi-value mono">{data?.averages.system ?? '—'}</p>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Últimas avaliações</h2>
        </div>
        <div className="panel-body">
          {!data || data.items.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Ainda sem avaliações. São pedidas automaticamente após o fim do horário de uma
              reserva.
            </p>
          ) : (
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Cliente</th>
                  <th>Quadra</th>
                  <th>Ambiente</th>
                  <th>Sistema</th>
                  <th>Comentário</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id}>
                    <td className="mono">
                      {i.submittedAt
                        ? new Date(i.submittedAt).toLocaleString('pt-BR')
                        : '—'}
                    </td>
                    <td style={{ fontWeight: 650 }}>{i.booking.customerName}</td>
                    <td>{i.booking.court.name}</td>
                    <td className="mono">{i.environmentScore}</td>
                    <td className="mono">{i.systemScore}</td>
                    <td>{i.comment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </AppShell>
  );
}
