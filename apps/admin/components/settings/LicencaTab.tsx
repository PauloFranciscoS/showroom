'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { LicenseInfo, LicenseStatus } from '@arenasport/shared';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import type { SettingsTabProps } from './types';

const STATUS_META: Record<LicenseStatus, { label: string; cls: string; hint: string }> = {
  active: { label: 'Ativa', cls: 'active', hint: 'Conta ativa e dentro do plano.' },
  trial: { label: 'Avaliação', cls: 'active', hint: 'Período de avaliação (trial).' },
  blocked: {
    label: 'Bloqueada (pagamento)',
    cls: 'offline',
    hint: 'Conta bloqueada por falta de pagamento. O painel não aceita novos cadastros e as TVs ficam sem conteúdo até regularizar.',
  },
  expired: {
    label: 'Expirada',
    cls: 'offline',
    hint: 'A licença expirou. Renove para voltar a operar.',
  },
  invalid: {
    label: 'Inválida',
    cls: 'offline',
    hint: 'Nenhuma chave válida ativada. Cole e ative a sua chave de licença.',
  },
};

export function LicencaTab({ active, setError, reportError }: SettingsTabProps) {
  const feedback = useSaveFeedback();
  const [info, setInfo] = useState<LicenseInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [key, setKey] = useState('');
  const [activating, setActivating] = useState(false);
  const load = useCallback(async () => {
    const lic = await api<LicenseInfo>('/license');
    setInfo(lic);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!active) return;
    load().catch((e) => {
      setError(e instanceof Error ? e.message : 'Erro ao carregar licença');
      setLoading(false);
    });
  }, [active, load, setError]);

  async function activate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setActivating(true);
    try {
      const lic = await api<LicenseInfo>('/license/activate', {
        method: 'POST',
        body: JSON.stringify({ key: key.trim() }),
      });
      setInfo(lic);
      setKey('');
      feedback.success('Licença ativada');
    } catch (err) {
      reportError(err, 'Chave inválida');
    } finally {
      setActivating(false);
    }
  }

  if (!active) return null;

  const meta = info ? STATUS_META[info.status] : null;

  return (
    <section className="panel" style={{ marginTop: 12 }}>
      <div className="panel-head">
        <h2>Licença</h2>
      </div>
      <div className="panel-body pad">
        {loading ? (
          <p className="muted">A carregar…</p>
        ) : !info ? (
          <p className="error">Não foi possível carregar a licença.</p>
        ) : (
          <div className="stack" style={{ gap: 16, maxWidth: 620 }}>
            {/* Estado atual */}
            <div className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="muted">Estado da conta:</span>
                {meta ? <span className={`badge ${meta.cls}`}>{meta.label}</span> : null}
                <span className="muted">
                  Plano <strong>{info.plan}</strong>
                </span>
              </div>
              {meta ? (
                <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
                  {meta.hint}
                </p>
              ) : null}
              {(info.status === 'blocked' || info.status === 'expired' || info.status === 'invalid') ? (
                <p className="error" style={{ margin: 0 }}>
                  Enquanto a conta não estiver ativa, novos cadastros ficam bloqueados e as TVs não
                  reproduzem conteúdo.
                </p>
              ) : null}
            </div>

            {/* Detalhes */}
            <div className="grid cols-2" style={{ gap: 10 }}>
              <div className="stack" style={{ gap: 2 }}>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Licenciada para
                </span>
                <span>{info.licensedTo || '—'}</span>
              </div>
              <div className="stack" style={{ gap: 2 }}>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Validade
                </span>
                <span>{info.expiresAt ? new Date(info.expiresAt).toLocaleDateString('pt-BR') : 'Sem expiração'}</span>
              </div>
              <div className="stack" style={{ gap: 2 }}>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Limite de unidades
                </span>
                <span>
                  {info.usage.units} / {info.maxUnits}
                </span>
              </div>
              <div className="stack" style={{ gap: 2 }}>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Dispositivos por unidade
                </span>
                <span>até {info.maxDevicesPerUnit}</span>
              </div>
            </div>

            {/* Ativar chave */}
            <form className="stack" onSubmit={activate} style={{ gap: 6 }}>
              <span className="muted">Chave de licença</span>
              <input
                className="input mono"
                placeholder={info.keyConfigured ? 'Cole uma nova chave para substituir' : 'Cole a sua chave de licença'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <button className="btn" type="submit" disabled={activating || key.trim().length < 8}>
                  {activating ? 'A validar…' : info.keyConfigured ? 'Substituir chave' : 'Ativar licença'}
                </button>
                {info.keyConfigured ? (
                  <span className="badge active">Chave configurada</span>
                ) : (
                  <span className="muted" style={{ fontSize: '0.85rem' }}>
                    A chave define plano, limites e validade.
                  </span>
                )}
              </div>
            </form>

          </div>
        )}
      </div>
    </section>
  );
}
