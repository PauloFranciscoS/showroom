'use client';

import { FormEvent, useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { API_URL, api, authHeaders } from '@/lib/api';
import { LOGO_UPLOAD_HINT, validateLogoFileBeforeUpload } from '@/lib/logo-upload';
import { resolveMediaUrl } from '@/lib/media-url';
import { clearMeCache, fetchMe } from '@/lib/me';
import { IS_SIGNAGE } from '@/lib/brand';
import { DAYS, type Est, type Hours, type SettingsEstTabProps } from './types';

/** Principais fusos horários do Brasil (IANA). Rótulos com GMT e estados cobertos. */
const BR_TIMEZONES: { value: string; label: string }[] = [
  { value: 'America/Sao_Paulo', label: 'Brasília — GMT-3 (SP, RJ, MG, Sul, DF)' },
  { value: 'America/Bahia', label: 'Bahia — GMT-3 (BA)' },
  { value: 'America/Fortaleza', label: 'Fortaleza — GMT-3 (CE, PI, RN, PB, PE, AL, SE)' },
  { value: 'America/Recife', label: 'Recife — GMT-3 (PE)' },
  { value: 'America/Maceio', label: 'Maceió — GMT-3 (AL)' },
  { value: 'America/Araguaina', label: 'Araguaína — GMT-3 (TO)' },
  { value: 'America/Belem', label: 'Belém — GMT-3 (PA, AP)' },
  { value: 'America/Santarem', label: 'Santarém — GMT-3 (PA oeste)' },
  { value: 'America/Campo_Grande', label: 'Campo Grande — GMT-4 (MS)' },
  { value: 'America/Cuiaba', label: 'Cuiabá — GMT-4 (MT)' },
  { value: 'America/Manaus', label: 'Manaus — GMT-4 (AM leste)' },
  { value: 'America/Boa_Vista', label: 'Boa Vista — GMT-4 (RR)' },
  { value: 'America/Porto_Velho', label: 'Porto Velho — GMT-4 (RO)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco — GMT-5 (AC)' },
  { value: 'America/Eirunepe', label: 'Eirunepé — GMT-5 (AM oeste)' },
  { value: 'America/Noronha', label: 'Fernando de Noronha — GMT-2' },
];

export function AmbienteTab({ est, active, setError, reportError }: SettingsEstTabProps) {
  const feedback = useSaveFeedback();
  const [companyName, setCompanyName] = useState(est.name || '');
  const [logoUrl, setLogoUrl] = useState<string | null>(est.logoUrl || null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [timezone, setTimezone] = useState(est.timezone || 'America/Sao_Paulo');
  const [contactEmail, setContactEmail] = useState(est.contactEmail || '');
  const [hours, setHours] = useState<Hours>(est.businessHours || {});
  const [autoStartSessions, setAutoStartSessions] = useState(est.autoStartSessions !== false);
  const [sessionGraceMin, setSessionGraceMin] = useState(
    typeof est.sessionGraceMin === 'number' ? est.sessionGraceMin : 5,
  );
  const [preGameLeadMin, setPreGameLeadMin] = useState(
    typeof est.preGameLeadMin === 'number' ? est.preGameLeadMin : 15,
  );

  async function onSaveAmbiente(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const saved = await api<Est>('/establishments/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: companyName.trim(),
          logoUrl: logoUrl || null,
          timezone,
          contactEmail: contactEmail || undefined,
          businessHours: hours,
          autoStartSessions,
          sessionGraceMin,
          preGameLeadMin,
        }),
      });
      if (saved.name) setCompanyName(saved.name);
      if (typeof saved.logoUrl !== 'undefined') setLogoUrl(saved.logoUrl || null);
      if (typeof saved.autoStartSessions === 'boolean') {
        setAutoStartSessions(saved.autoStartSessions);
      }
      clearMeCache();
      await fetchMe({ force: true });
      feedback.success('Ambiente guardado');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro';
      setError(message);
      feedback.error(message);
    }
  }

  if (!active) return null;

  return (
    <section className="panel" style={{ marginTop: 12 }}>
      <div className="panel-head">
        <h2>Horário e contacto</h2>
      </div>
      <div className="panel-body pad">
        <form className="stack" onSubmit={onSaveAmbiente} style={{ gap: 14, maxWidth: 560 }}>
          <label className="stack" style={{ gap: 4 }}>
            <span className="muted">Nome da empresa</span>
            <input
              className="input"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              required
              minLength={2}
            />
          </label>
          <div className="stack" style={{ gap: 8 }}>
            <span className="muted">Logo (sidebar, topbar e ícone da aba)</span>
            <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
              {LOGO_UPLOAD_HINT}
            </p>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolveMediaUrl(logoUrl) || undefined}
                alt="Logo"
                style={{
                  width: 72,
                  height: 72,
                  objectFit: 'contain',
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  background: '#fff',
                }}
              />
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                Sem logo — usa o ícone padrão ArenaSport.
              </p>
            )}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <label className="btn secondary btn-sm" style={{ cursor: 'pointer' }}>
                {uploadingLogo ? 'A enviar…' : 'Enviar logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  hidden
                  disabled={uploadingLogo}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const clientErr = await validateLogoFileBeforeUpload(file);
                    if (clientErr) {
                      setError(clientErr);
                      return;
                    }
                    setUploadingLogo(true);
                    setError('');
                    try {
                      const fd = new FormData();
                      fd.append('file', file);
                      // Sessão por cookie HttpOnly; o cabeçalho anti-CSRF acompanha o upload.
                      const res = await fetch(`${API_URL}/api/establishments/me/logo`, {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: authHeaders(),
                        body: fd,
                      });
                      if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(err.message || `Erro ${res.status}`);
                      }
                      const saved = (await res.json()) as Est;
                      setLogoUrl(saved.logoUrl || null);
                      clearMeCache();
                      await fetchMe({ force: true });
                      feedback.success('Logo atualizado');
                    } catch (err) {
                      reportError(err, 'Erro no logo');
                    } finally {
                      setUploadingLogo(false);
                    }
                  }}
                />
              </label>
              {logoUrl ? (
                <button
                  type="button"
                  className="btn secondary btn-sm"
                  onClick={() => setLogoUrl(null)}
                >
                  Remover logo
                </button>
              ) : null}
            </div>
          </div>
          <label className="stack" style={{ gap: 4 }}>
            <span className="muted">Fuso horário</span>
            <select
              className="input"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              required
            >
              {timezone && !BR_TIMEZONES.some((z) => z.value === timezone) ? (
                <option value={timezone}>{timezone} (atual)</option>
              ) : null}
              {BR_TIMEZONES.map((z) => (
                <option key={z.value} value={z.value}>
                  {z.label}
                </option>
              ))}
            </select>
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              Define o relógio do sistema: horários e dias dos agendamentos seguem este fuso.
            </span>
          </label>
          <label className="stack" style={{ gap: 4 }}>
            <span className="muted">E-mail de contacto do estabelecimento</span>
            <input
              className="input"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="contato@suaarena.com"
            />
          </label>
          {!IS_SIGNAGE && (
            <>
              <label className="row" style={{ gap: 8, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={autoStartSessions}
                  onChange={(e) => setAutoStartSessions(e.target.checked)}
                />
                <span>
                  Iniciar horário automaticamente quando a quadra estiver livre, os controlos A/B
                  desligados e houver reserva na janela (até a antecedência da TV)
                </span>
              </label>
              <div className="grid cols-2" style={{ gap: 12 }}>
                <label className="stack" style={{ gap: 4 }}>
                  <span className="muted">Tolerância após o horário (min)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={30}
                    value={sessionGraceMin}
                    onChange={(e) => setSessionGraceMin(Number(e.target.value))}
                  />
                  <span className="muted" style={{ fontSize: '0.85rem' }}>
                    Até quantos minutos depois do fim o jogo pode continuar; depois disso os controlos são desligados.
                  </span>
                </label>
                <label className="stack" style={{ gap: 4 }}>
                  <span className="muted">Antecedência na TV (min)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={120}
                    value={preGameLeadMin}
                    onChange={(e) => setPreGameLeadMin(Number(e.target.value))}
                  />
                  <span className="muted" style={{ fontSize: '0.85rem' }}>
                    Quantos minutos antes da reserva a TV deixa o vídeo ecrã inteiro e mostra placar e QR.
                  </span>
                </label>
              </div>
            </>
          )}
          <h3 style={{ margin: '8px 0 0', fontSize: '1rem' }}>Horário comercial</h3>
          <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
            Lembretes de reserva (24h antes) só são enviados dentro deste horário.
          </p>
          {DAYS.map((d) => {
            const day = hours[d.key];
            const open = Boolean(day);
            return (
              <div key={d.key} className="row" style={{ gap: 10, alignItems: 'center' }}>
                <label className="row" style={{ gap: 6, minWidth: 110 }}>
                  <input
                    type="checkbox"
                    checked={open}
                    onChange={(e) => {
                      setHours((prev) => {
                        const next = { ...prev };
                        if (e.target.checked) {
                          next[d.key] = { open: '08:00', close: '22:00' };
                        } else {
                          delete next[d.key];
                        }
                        return next;
                      });
                    }}
                  />
                  {d.label}
                </label>
                {open ? (
                  <>
                    <input
                      className="input"
                      type="time"
                      style={{ width: 120 }}
                      value={day.open}
                      onChange={(e) =>
                        setHours((prev) => ({
                          ...prev,
                          [d.key]: { ...prev[d.key], open: e.target.value },
                        }))
                      }
                    />
                    <span className="muted">até</span>
                    <input
                      className="input"
                      type="time"
                      style={{ width: 120 }}
                      value={day.close}
                      onChange={(e) =>
                        setHours((prev) => ({
                          ...prev,
                          [d.key]: { ...prev[d.key], close: e.target.value },
                        }))
                      }
                    />
                  </>
                ) : (
                  <span className="muted">Fechado</span>
                )}
              </div>
            );
          })}
          <button className="btn" type="submit">
            Guardar ambiente
          </button>
        </form>
      </div>
    </section>
  );
}
