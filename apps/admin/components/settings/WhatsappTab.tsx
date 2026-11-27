'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import { emptyWa, type Est, type SettingsEstTabProps, type WhatsappConfig } from './types';

type WaStatus = {
  connected?: boolean;
  status?: string;
  sessionId?: string | null;
  error?: string;
};

export function WhatsappTab({ est, active, setError, reportError }: SettingsEstTabProps) {
  const feedback = useSaveFeedback();
  const [waConfig, setWaConfig] = useState<WhatsappConfig>({
    ...emptyWa,
    ...(est.whatsappConfig || {}),
  });
  const [waStatus, setWaStatus] = useState<WaStatus | null>(null);
  const [waQr, setWaQr] = useState<string | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [testPhone, setTestPhone] = useState('');

  useEffect(() => {
    if (!active) return;
    api<WaStatus>('/whatsapp/status')
      .then(setWaStatus)
      .catch(() => setWaStatus(null));
  }, [active]);

  async function onSaveWhatsapp(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const saved = await api<Est>('/establishments/me', {
        method: 'PATCH',
        body: JSON.stringify({ whatsappConfig: waConfig }),
      });
      if (saved.whatsappConfig) setWaConfig({ ...emptyWa, ...saved.whatsappConfig });
      feedback.success('WhatsApp guardado');
    } catch (err) {
      reportError(err);
    }
  }

  async function startWaSession() {
    setWaBusy(true);
    setError('');
    try {
      await api('/establishments/me', {
        method: 'PATCH',
        body: JSON.stringify({ whatsappConfig: { ...waConfig, provider: 'openwa' } }),
      });
      setWaConfig((p) => ({ ...p, provider: 'openwa' }));
      const res = await api<{ sessionId: string; status: string; qr: string }>(
        '/whatsapp/session/start',
        { method: 'POST' },
      );
      setWaQr(res.qr || null);
      setWaStatus({ sessionId: res.sessionId, status: res.status, connected: false });
      feedback.success('Escaneie o QR com o WhatsApp do número dedicado.');
    } catch (err) {
      reportError(err, 'Erro ao iniciar sessão');
    } finally {
      setWaBusy(false);
    }
  }

  async function disconnectWa() {
    setWaBusy(true);
    try {
      await api('/whatsapp/session/disconnect', { method: 'POST' });
      setWaQr(null);
      setWaStatus({ connected: false, status: 'idle', sessionId: null });
      feedback.success('Sessão WhatsApp desligada');
    } catch (err) {
      reportError(err);
    } finally {
      setWaBusy(false);
    }
  }

  async function sendWaTest() {
    setWaBusy(true);
    setError('');
    try {
      await api('/whatsapp/test', {
        method: 'POST',
        body: JSON.stringify({ phone: testPhone }),
      });
      feedback.success('Mensagem de teste enviada');
    } catch (err) {
      reportError(err, 'Erro no teste');
    } finally {
      setWaBusy(false);
    }
  }

  if (!active) return null;

  return (
    <section className="panel" style={{ marginTop: 12 }}>
      <div className="panel-head">
        <h2>WhatsApp (OpenWA)</h2>
      </div>
      <div className="panel-body pad">
        <form className="stack" onSubmit={onSaveWhatsapp} style={{ gap: 14, maxWidth: 560 }}>
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            Gateway self-hosted OpenWA para lembrete de horário e avaliação pós-jogo. Use um{' '}
            <strong>número dedicado</strong> (risco de restrição em clientes não oficiais). O
            operador liga a sessão aqui — sem login no dashboard OpenWA.
          </p>
          <label className="stack" style={{ gap: 4 }}>
            <span className="muted">Provedor</span>
            <select
              className="input"
              value={waConfig.provider}
              onChange={(e) =>
                setWaConfig((p) => ({
                  ...p,
                  provider: e.target.value as WhatsappConfig['provider'],
                }))
              }
            >
              <option value="log">Só log (dev)</option>
              <option value="openwa">OpenWA</option>
              <option value="meta">Meta Cloud API (env do servidor)</option>
            </select>
          </label>
          {waConfig.provider === 'openwa' ? (
            <>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">URL base OpenWA</span>
                <input
                  className="input mono"
                  placeholder="http://openwa:2785"
                  value={waConfig.baseUrl}
                  onChange={(e) => setWaConfig((p) => ({ ...p, baseUrl: e.target.value }))}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">API key OpenWA</span>
                <input
                  className="input mono"
                  type="password"
                  autoComplete="new-password"
                  value={waConfig.apiKey}
                  onChange={(e) => setWaConfig((p) => ({ ...p, apiKey: e.target.value }))}
                  placeholder="••••••••"
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Nome da sessão</span>
                <input
                  className="input"
                  value={waConfig.sessionName}
                  onChange={(e) =>
                    setWaConfig((p) => ({ ...p, sessionName: e.target.value }))
                  }
                />
              </label>
            </>
          ) : null}
          <label className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={waConfig.reminderEnabled}
              onChange={(e) =>
                setWaConfig((p) => ({ ...p, reminderEnabled: e.target.checked }))
              }
            />
            <span>Enviar lembrete ~24h antes</span>
          </label>
          <label className="stack" style={{ gap: 4 }}>
            <span className="muted">Texto lembrete (opcional; {'{nome} {quadra} {horario}'})</span>
            <textarea
              className="input"
              rows={3}
              value={waConfig.reminderText}
              onChange={(e) => setWaConfig((p) => ({ ...p, reminderText: e.target.value }))}
            />
          </label>
          <label className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={waConfig.feedbackEnabled}
              onChange={(e) =>
                setWaConfig((p) => ({ ...p, feedbackEnabled: e.target.checked }))
              }
            />
            <span>Enviar pedido de avaliação pós-jogo</span>
          </label>
          <label className="stack" style={{ gap: 4 }}>
            <span className="muted">Texto avaliação (opcional; {'{nome} {link}'})</span>
            <textarea
              className="input"
              rows={3}
              value={waConfig.feedbackText}
              onChange={(e) => setWaConfig((p) => ({ ...p, feedbackText: e.target.value }))}
            />
          </label>
          <button className="btn" type="submit">
            Guardar WhatsApp
          </button>
        </form>

        {waConfig.provider === 'openwa' ? (
          <div className="stack" style={{ gap: 12, marginTop: 20, maxWidth: 560 }}>
            <p style={{ margin: 0 }}>
              Sessão:{' '}
              {waStatus?.connected ? (
                <span className="badge active">Conectado</span>
              ) : (
                <span className="badge offline">{waStatus?.status || 'idle'}</span>
              )}
              {waStatus?.sessionId ? (
                <span className="mono muted" style={{ marginLeft: 8, fontSize: 12 }}>
                  {waStatus.sessionId}
                </span>
              ) : null}
            </p>
            {waStatus?.error ? <p className="error">{waStatus.error}</p> : null}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                className="btn"
                type="button"
                disabled={waBusy}
                onClick={() => void startWaSession()}
              >
                {waBusy ? '…' : 'Ligar / mostrar QR'}
              </button>
              <button
                className="btn secondary"
                type="button"
                disabled={waBusy}
                onClick={() => void disconnectWa()}
              >
                Desligar sessão
              </button>
            </div>
            {waQr ? (
              <div className="stack" style={{ gap: 8 }}>
                <span className="muted">Escaneie no telemóvel:</span>
                {waQr.startsWith('data:') || waQr.startsWith('http') ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={waQr}
                    alt="QR WhatsApp"
                    style={{ width: 240, height: 240, background: '#fff' }}
                  />
                ) : (
                  <pre
                    className="mono"
                    style={{
                      fontSize: 10,
                      maxHeight: 200,
                      overflow: 'auto',
                      padding: 8,
                      background: 'var(--surface-2)',
                      color: 'var(--ink)',
                      borderRadius: 6,
                    }}
                  >
                    {waQr.slice(0, 800)}
                  </pre>
                )}
              </div>
            ) : null}
            <div className="row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <label className="stack" style={{ gap: 4, flex: 1, minWidth: 180 }}>
                <span className="muted">Telefone teste</span>
                <input
                  className="input"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="5511999999999"
                />
              </label>
              <button
                className="btn secondary"
                type="button"
                disabled={waBusy || !testPhone}
                onClick={() => void sendWaTest()}
              >
                Enviar teste
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
