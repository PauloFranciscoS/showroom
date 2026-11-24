'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import type { ContentSchedule } from '@arenasport/shared';

type Unit = { id: string; name: string };
type Playlist = { id: string; name: string };

const WEEKDAYS = [
  { value: 0, label: 'Dom' },
  { value: 1, label: 'Seg' },
  { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' },
  { value: 4, label: 'Qui' },
  { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
];

function minutesToTime(min: number | null): string {
  if (min == null) return '';
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function timeToMinutes(value: string): number | null {
  if (!value) return null;
  const [h, m] = value.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function windowLabel(s: ContentSchedule): string {
  if (s.startMinute == null || s.endMinute == null) return 'Dia todo';
  return `${minutesToTime(s.startMinute)}–${minutesToTime(s.endMinute)}`;
}

function weekdaysLabel(days: number[]): string {
  if (!days || days.length === 0) return 'Todos os dias';
  return WEEKDAYS.filter((w) => days.includes(w.value))
    .map((w) => w.label)
    .join(', ');
}

/** Hoje em 'YYYY-MM-DD' (hora local do navegador) — usado como mínimo do seletor de data. */
function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function dateBr(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function periodLabel(s: ContentSchedule): string {
  const from = dateBr(s.startsOn);
  const to = dateBr(s.endsOn);
  if (from && to) return `${from} – ${to}`;
  if (from) return `a partir de ${from}`;
  if (to) return `até ${to}`;
  return 'Sempre';
}

type FormState = {
  id: string | null;
  unitId: string;
  playlistId: string;
  name: string;
  start: string;
  end: string;
  startsOn: string;
  endsOn: string;
  weekdays: number[];
  priority: number;
  active: boolean;
};

const EMPTY_FORM: FormState = {
  id: null,
  unitId: '',
  playlistId: '',
  name: '',
  start: '',
  end: '',
  startsOn: '',
  endsOn: '',
  weekdays: [],
  priority: 0,
  active: true,
};

export default function AgendamentoPage() {
  const [items, setItems] = useState<ContentSchedule[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [list, u, p] = await Promise.all([
      api<ContentSchedule[]>('/schedules'),
      api<Unit[]>('/units'),
      api<Playlist[]>('/playlists'),
    ]);
    setItems(list);
    setUnits(u);
    setPlaylists(p);
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
  }, [load]);

  function resetForm() {
    setForm(EMPTY_FORM);
  }

  function toggleWeekday(value: number) {
    setForm((f) => ({
      ...f,
      weekdays: f.weekdays.includes(value)
        ? f.weekdays.filter((d) => d !== value)
        : [...f.weekdays, value].sort((a, b) => a - b),
    }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    const startMinute = timeToMinutes(form.start);
    const endMinute = timeToMinutes(form.end);
    if ((startMinute == null) !== (endMinute == null)) {
      setError('Informe início e fim do horário, ou deixe ambos vazios para o dia todo.');
      return;
    }
    if (form.startsOn && form.endsOn && form.startsOn > form.endsOn) {
      setError('A data de início da campanha não pode ser depois da data de fim.');
      return;
    }
    const body = {
      unitId: form.unitId,
      playlistId: form.playlistId,
      name: form.name.trim(),
      startMinute,
      endMinute,
      weekdays: form.weekdays,
      startsOn: form.startsOn || null,
      endsOn: form.endsOn || null,
      priority: form.priority,
      active: form.active,
    };
    setSaving(true);
    try {
      if (form.id) {
        const { unitId: _unitId, ...patch } = body;
        void _unitId;
        await api(`/schedules/${form.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
        setMsg('Agendamento atualizado');
      } else {
        await api('/schedules', { method: 'POST', body: JSON.stringify(body) });
        setMsg('Agendamento criado');
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar agendamento');
    } finally {
      setSaving(false);
    }
  }

  function edit(s: ContentSchedule) {
    setForm({
      id: s.id,
      unitId: s.unitId,
      playlistId: s.playlistId,
      name: s.name,
      start: minutesToTime(s.startMinute),
      end: minutesToTime(s.endMinute),
      startsOn: s.startsOn || '',
      endsOn: s.endsOn || '',
      weekdays: s.weekdays || [],
      priority: s.priority,
      active: s.active,
    });
  }

  async function remove(s: ContentSchedule) {
    if (!confirm(`Remover o agendamento «${s.name}»?`)) return;
    setError('');
    setMsg('');
    try {
      await api(`/schedules/${s.id}`, { method: 'DELETE' });
      setMsg('Agendamento removido');
      if (form.id === s.id) resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover');
    }
  }

  const noUnits = !loading && units.length === 0;
  const noPlaylists = !loading && playlists.length === 0;

  return (
    <AppShell subtitle="Agendamento de conteúdo">
      <p className="muted" style={{ margin: 0 }}>
        Programe qual playlist cada <strong>unidade</strong> exibe em cada horário e dia. Quando um
        agendamento está no ar, as TVs daquela unidade passam a playlist agendada; fora dele, voltam
        à playlist própria ou à padrão.
      </p>

      {noUnits ? (
        <p className="muted" style={{ margin: '8px 0 0' }}>
          Cadastre uma <Link href="/cadastros/units">unidade</Link> antes de agendar.
        </p>
      ) : null}
      {noPlaylists ? (
        <p className="muted" style={{ margin: '8px 0 0' }}>
          Crie uma <Link href="/cadastros/media">playlist</Link> antes de agendar.
        </p>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>{form.id ? 'Editar agendamento' : 'Novo agendamento'}</h2>
          {form.id ? (
            <button className="btn secondary btn-sm" type="button" onClick={resetForm}>
              Cancelar edição
            </button>
          ) : null}
        </div>
        <div className="panel-body pad">
          <form className="stack" onSubmit={submit} style={{ gap: 12, maxWidth: 560 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Nome</span>
              <input
                className="input"
                placeholder="Ex.: Promoções da manhã"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                minLength={2}
                required
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Unidade</span>
              <select
                className="input"
                value={form.unitId}
                onChange={(e) => setForm((f) => ({ ...f, unitId: e.target.value }))}
                required
                disabled={!!form.id}
              >
                <option value="">Selecione…</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              {form.id ? (
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  A unidade não muda na edição. Remova e crie outro para trocar de unidade.
                </span>
              ) : null}
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Playlist</span>
              <select
                className="input"
                value={form.playlistId}
                onChange={(e) => setForm((f) => ({ ...f, playlistId: e.target.value }))}
                required
              >
                <option value="">Selecione…</option>
                {playlists.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Início</span>
                <input
                  className="input"
                  type="time"
                  value={form.start}
                  onChange={(e) => setForm((f) => ({ ...f, start: e.target.value }))}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Fim</span>
                <input
                  className="input"
                  type="time"
                  value={form.end}
                  onChange={(e) => setForm((f) => ({ ...f, end: e.target.value }))}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Prioridade</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={1000}
                  style={{ width: 100 }}
                  value={form.priority}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, priority: Number(e.target.value) || 0 }))
                  }
                />
              </label>
            </div>
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              Deixe os horários vazios para o dia todo. Maior prioridade vence quando dois
              agendamentos coincidem.
            </span>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Entra no ar em (data)</span>
                <input
                  className="input"
                  type="date"
                  min={todayStr()}
                  value={form.startsOn}
                  onChange={(e) => setForm((f) => ({ ...f, startsOn: e.target.value }))}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Sai do ar em (data)</span>
                <input
                  className="input"
                  type="date"
                  min={form.startsOn || todayStr()}
                  value={form.endsOn}
                  onChange={(e) => setForm((f) => ({ ...f, endsOn: e.target.value }))}
                />
              </label>
            </div>
            <span className="muted" style={{ fontSize: '0.85rem' }}>
              Programe campanhas futuras: escolha a data em que o conteúdo entra no ar. Deixe as datas
              vazias para valer sempre. Dentro do período, ainda valem o horário e os dias da semana.
            </span>
            <div className="stack" style={{ gap: 4 }}>
              <span className="muted">Dias da semana (vazio = todos)</span>
              <div className="actions" style={{ flexWrap: 'wrap' }}>
                {WEEKDAYS.map((w) => (
                  <label key={w.value} className="row" style={{ gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={form.weekdays.includes(w.value)}
                      onChange={() => toggleWeekday(w.value)}
                    />
                    <span>{w.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <label className="row" style={{ gap: 6, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
              />
              <span>Ativo</span>
            </label>
            <button
              className="btn"
              type="submit"
              disabled={saving || noUnits || noPlaylists || !form.unitId || !form.playlistId}
            >
              {saving ? 'Salvando…' : form.id ? 'Guardar' : 'Criar agendamento'}
            </button>
          </form>
          {error ? <p className="error" style={{ marginTop: 10 }}>{error}</p> : null}
          {msg ? <p className="success" style={{ marginTop: 10 }}>{msg}</p> : null}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Agendamentos ({items.length})</h2>
        </div>
        <div className="panel-body">
          {loading ? (
            <p className="muted" style={{ padding: 14 }}>
              A carregar…
            </p>
          ) : items.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Nenhum agendamento. As TVs seguem a playlist própria ou a padrão.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Unidade</th>
                    <th>Playlist</th>
                    <th>Período</th>
                    <th>Horário</th>
                    <th>Dias</th>
                    <th style={{ textAlign: 'right' }}>Prioridade</th>
                    <th>Estado</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((s) => (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 650 }}>{s.name}</td>
                      <td>{s.unitName || '—'}</td>
                      <td>{s.playlistName || '—'}</td>
                      <td>{periodLabel(s)}</td>
                      <td className="mono">{windowLabel(s)}</td>
                      <td>{weekdaysLabel(s.weekdays)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {s.priority}
                      </td>
                      <td>
                        <span className={`badge ${s.active ? 'active' : 'offline'}`}>
                          {s.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td>
                        <div className="actions" style={{ justifyContent: 'flex-end' }}>
                          <button
                            className="btn secondary btn-sm"
                            type="button"
                            onClick={() => edit(s)}
                          >
                            Editar
                          </button>
                          <button
                            className="btn secondary btn-sm"
                            type="button"
                            onClick={() => remove(s)}
                          >
                            Remover
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </AppShell>
  );
}
