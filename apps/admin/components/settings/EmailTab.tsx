'use client';

import { FormEvent, useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import { emptyEmail, type EmailConfig, type Est, type SettingsEstTabProps } from './types';

export function EmailTab({ est, active, setError, reportError }: SettingsEstTabProps) {
  const feedback = useSaveFeedback();
  const [emailConfig, setEmailConfig] = useState<EmailConfig>({
    ...emptyEmail,
    ...(est.emailConfig || {}),
  });

  async function onSaveEmail(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const saved = await api<Est>('/establishments/me', {
        method: 'PATCH',
        body: JSON.stringify({ emailConfig }),
      });
      if (saved.emailConfig) setEmailConfig({ ...emptyEmail, ...saved.emailConfig });
      feedback.success('E-mail (SMTP) guardado');
    } catch (err) {
      reportError(err);
    }
  }

  if (!active) return null;

  return (
    <section className="panel" style={{ marginTop: 12 }}>
      <div className="panel-head">
        <h2>Servidor de e-mail (SMTP)</h2>
      </div>
      <div className="panel-body pad">
        <form className="stack" onSubmit={onSaveEmail} style={{ gap: 14, maxWidth: 560 }}>
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            Lembretes de reserva e pedidos de avaliação. Sem SMTP ativo, os envios ficam só em
            log.
          </p>
          <label className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={emailConfig.enabled}
              onChange={(e) =>
                setEmailConfig((p) => ({ ...p, enabled: e.target.checked }))
              }
            />
            <span>Ativar envio de e-mail por SMTP</span>
          </label>
          {emailConfig.enabled ? (
            <>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Servidor (host)</span>
                <input
                  className="input mono"
                  placeholder="smtp.seudominio.com"
                  value={emailConfig.host}
                  onChange={(e) => setEmailConfig((p) => ({ ...p, host: e.target.value }))}
                  required={emailConfig.enabled}
                />
              </label>
              <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
                <label className="stack" style={{ gap: 4, minWidth: 120 }}>
                  <span className="muted">Porta</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={65535}
                    value={emailConfig.port}
                    onChange={(e) =>
                      setEmailConfig((p) => ({
                        ...p,
                        port: Number(e.target.value) || 587,
                      }))
                    }
                  />
                </label>
                <label className="row" style={{ gap: 8, alignItems: 'center', marginTop: 22 }}>
                  <input
                    type="checkbox"
                    checked={emailConfig.secure}
                    onChange={(e) =>
                      setEmailConfig((p) => ({ ...p, secure: e.target.checked }))
                    }
                  />
                  <span>TLS/SSL (porta 465 normalmente)</span>
                </label>
              </div>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Usuário SMTP</span>
                <input
                  className="input"
                  value={emailConfig.user}
                  onChange={(e) => setEmailConfig((p) => ({ ...p, user: e.target.value }))}
                  autoComplete="off"
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Senha SMTP</span>
                <input
                  className="input"
                  type="password"
                  value={emailConfig.password}
                  onChange={(e) =>
                    setEmailConfig((p) => ({ ...p, password: e.target.value }))
                  }
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Remetente (From)</span>
                <input
                  className="input"
                  type="email"
                  value={emailConfig.from}
                  onChange={(e) => setEmailConfig((p) => ({ ...p, from: e.target.value }))}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Nome do remetente</span>
                <input
                  className="input"
                  value={emailConfig.fromName}
                  onChange={(e) =>
                    setEmailConfig((p) => ({ ...p, fromName: e.target.value }))
                  }
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Reply-To (opcional)</span>
                <input
                  className="input"
                  type="email"
                  value={emailConfig.replyTo}
                  onChange={(e) =>
                    setEmailConfig((p) => ({ ...p, replyTo: e.target.value }))
                  }
                />
              </label>
            </>
          ) : null}
          <button className="btn" type="submit">
            Guardar e-mail
          </button>
        </form>
      </div>
    </section>
  );
}
