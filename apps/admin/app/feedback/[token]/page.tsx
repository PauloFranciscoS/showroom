'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

type FeedbackView = {
  token: string;
  establishmentName: string;
  courtName: string;
  customerName: string;
  submitted: boolean;
  environmentScore?: number | null;
  systemScore?: number | null;
  comment?: string | null;
};

const API =
  typeof window !== 'undefined'
    ? ''
    : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function PublicFeedbackPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [view, setView] = useState<FeedbackView | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [environmentScore, setEnvironmentScore] = useState(5);
  const [systemScore, setSystemScore] = useState(5);
  const [comment, setComment] = useState('');

  useEffect(() => {
    fetch(`${API}/api/feedback/${token}`)
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Link inválido');
        return res.json();
      })
      .then((v: FeedbackView) => {
        setView(v);
        setDone(v.submitted);
      })
      .catch((e) => setError(e.message));
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch(`${API}/api/feedback/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ environmentScore, systemScore, comment }),
      });
      if (!res.ok) {
        throw new Error((await res.json().catch(() => ({}))).message || 'Erro ao enviar');
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro');
    }
  }

  return (
    <div className="login-shell">
      <div className="login-panel" style={{ width: 'min(480px, 100%)' }}>
        <p className="login-brand">ArenaSport</p>
        {view ? (
          <>
            <p className="muted" style={{ marginTop: 0 }}>
              {view.establishmentName} · {view.courtName}
            </p>
            <p>
              Olá <strong>{view.customerName}</strong>, como foi a sua experiência?
            </p>
          </>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        {done ? (
          <p className="success">Obrigado pela avaliação!</p>
        ) : view ? (
          <form className="stack" onSubmit={onSubmit} style={{ gap: 14 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Ambiente (1–5)</span>
              <input
                className="input"
                type="number"
                min={1}
                max={5}
                value={environmentScore}
                onChange={(e) => setEnvironmentScore(Number(e.target.value))}
                required
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Sistema / app (1–5)</span>
              <input
                className="input"
                type="number"
                min={1}
                max={5}
                value={systemScore}
                onChange={(e) => setSystemScore(Number(e.target.value))}
                required
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Comentário (opcional)</span>
              <textarea
                className="textarea"
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </label>
            <button className="btn" type="submit">
              Enviar avaliação
            </button>
          </form>
        ) : !error ? (
          <p className="muted">A carregar…</p>
        ) : null}
      </div>
    </div>
  );
}
