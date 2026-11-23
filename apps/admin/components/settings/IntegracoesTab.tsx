'use client';

import { useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import type { SettingsEstTabProps } from './types';

export function IntegracoesTab({ est, active, setError, reportError }: SettingsEstTabProps) {
  const feedback = useSaveFeedback();
  const [apiKeyPreview, setApiKeyPreview] = useState<string | null>(est.apiKeyPreview || null);
  const [apiKeyConfigured, setApiKeyConfigured] = useState(Boolean(est.apiKeyConfigured));
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);
  const [rotatingKey, setRotatingKey] = useState(false);

  async function rotateApiKey() {
    const confirmMsg = apiKeyConfigured
      ? 'Regenerar a API key? A chave atual deixa de funcionar em integrações externas.'
      : 'Gerar API key para integração da agenda?';
    if (!confirm(confirmMsg)) return;
    setError('');
    setRotatingKey(true);
    try {
      const res = await api<{
        apiKey: string;
        apiKeyPreview: string;
        apiKeyConfigured: boolean;
      }>('/establishments/me/rotate-api-key', { method: 'POST' });
      setRevealedApiKey(res.apiKey);
      setApiKeyPreview(res.apiKeyPreview);
      setApiKeyConfigured(true);
      feedback.success('API key gerada — copie agora; ela não será mostrada de novo por completo.');
    } catch (err) {
      reportError(err, 'Erro ao gerar chave');
    } finally {
      setRotatingKey(false);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      feedback.success('Copiado para a área de transferência');
    } catch {
      reportError('Não foi possível copiar', 'Não foi possível copiar');
    }
  }

  if (!active) return null;

  return (
    <section className="panel" style={{ marginTop: 12 }}>
      <div className="panel-head">
        <h2>API key — integração da agenda</h2>
      </div>
      <div className="panel-body pad stack" style={{ gap: 12, maxWidth: 640 }}>
        <p className="muted" style={{ margin: 0 }}>
          Autentica sistemas externos (site de reservas, ERP) para criar/atualizar reservas via{' '}
          <code className="mono">POST /api/integrations/bookings</code> com header{' '}
          <code className="mono">X-Api-Key</code>.
        </p>
        <p style={{ margin: 0 }}>
          Estado:{' '}
          {apiKeyConfigured ? (
            <span className="badge active">Configurada</span>
          ) : (
            <span className="badge offline">Ainda não gerada</span>
          )}
          {apiKeyPreview ? (
            <span className="mono muted" style={{ marginLeft: 10 }}>
              termina em {apiKeyPreview}
            </span>
          ) : null}
        </p>
        {revealedApiKey ? (
          <div className="stack" style={{ gap: 8 }}>
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              Chave completa (copie agora):
            </span>
            <code
              className="mono"
              style={{
                display: 'block',
                padding: 10,
                background: 'var(--surface-2, #f2f2f2)',
                borderRadius: 6,
                wordBreak: 'break-all',
                fontSize: 13,
              }}
            >
              {revealedApiKey}
            </code>
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => copyText(revealedApiKey)}
              >
                Copiar chave
              </button>
              <button
                className="btn secondary btn-sm"
                type="button"
                onClick={() => setRevealedApiKey(null)}
              >
                Ocultar
              </button>
            </div>
          </div>
        ) : null}
        <button
          className="btn"
          type="button"
          disabled={rotatingKey}
          onClick={() => void rotateApiKey()}
        >
          {rotatingKey
            ? 'A gerar…'
            : apiKeyConfigured
              ? 'Regenerar API key'
              : 'Gerar API key'}
        </button>
      </div>
    </section>
  );
}
