'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { AmbienteTab } from '@/components/settings/AmbienteTab';
import { AuditoriaTab } from '@/components/settings/AuditoriaTab';
import { EmailTab } from '@/components/settings/EmailTab';
import { IntegracoesTab } from '@/components/settings/IntegracoesTab';
import { LicencaTab } from '@/components/settings/LicencaTab';
import { MidiaTab } from '@/components/settings/MidiaTab';
import { WhatsappTab } from '@/components/settings/WhatsappTab';
import { TABS, type Est, type Tab } from '@/components/settings/types';
import { api } from '@/lib/api';
import { fetchMe } from '@/lib/me';

export default function SettingsPage() {
  const router = useRouter();
  const feedback = useSaveFeedback();
  function reportError(err: unknown, fallback = 'Erro') {
    const message =
      typeof err === 'string'
        ? err
        : err instanceof Error
          ? err.message
          : fallback;
    setError(message);
    feedback.error(message);
  }
  const [tab, setTab] = useState<Tab>('ambiente');
  const [est, setEst] = useState<Est | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash.replace('#', '') : '';
    const valid = TABS.map((t) => t[0]) as string[];
    if (valid.includes(hash)) setTab(hash as Tab);
  }, []);

  useEffect(() => {
    Promise.all([api<Est>('/establishments/me'), fetchMe()])
      .then(async ([loaded, me]) => {
        if (me.role !== 'owner' && me.role !== 'admin') {
          router.replace('/dashboard');
          return;
        }
        setEst(loaded);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, [router]);

  function selectTab(key: Tab) {
    setTab(key);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${key}`);
    }
  }

  if (loading) {
    return (
      <AppShell subtitle="Configuração">
        <p className="muted">A carregar…</p>
      </AppShell>
    );
  }

  // Em caso de falha ao carregar, as abas usam os mesmos valores por omissão de antes.
  const shared = est ?? ({} as Est);
  const tabProps = { setError, reportError };

  return (
    <AppShell subtitle="Configuração">
      <p className="muted" style={{ margin: 0 }}>
        Ambiente, mídia, e-mail, integrações, WhatsApp e auditoria. Usuários ficam em Cadastros.
      </p>
      {error ? <p className="error">{error}</p> : null}

      <div className="erp-segment-tabs" style={{ marginTop: 8 }}>
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? 'btn btn-sm' : 'btn secondary btn-sm'}
            onClick={() => selectTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Abas sempre montadas (renderizam null quando inativas) para manter o estado ao trocar. */}
      <AmbienteTab est={shared} active={tab === 'ambiente'} {...tabProps} />
      <MidiaTab est={shared} active={tab === 'midia'} {...tabProps} />
      <LicencaTab active={tab === 'licenca'} {...tabProps} />
      <EmailTab est={shared} active={tab === 'email'} {...tabProps} />
      <IntegracoesTab est={shared} active={tab === 'integracoes'} {...tabProps} />
      <WhatsappTab est={shared} active={tab === 'whatsapp'} {...tabProps} />
      <AuditoriaTab active={tab === 'auditoria'} {...tabProps} />
    </AppShell>
  );
}
