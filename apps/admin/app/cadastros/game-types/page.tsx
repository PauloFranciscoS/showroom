'use client';

import { FormEvent, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { fetchMe } from '@/lib/me';
import { isAdminRole } from '@/lib/roles';

type GameType = { id: string; name: string; slug: string; rules: Record<string, unknown> };

type SuggestResult = {
  suggestedName: string;
  suggestedSlug: string;
  explanation: string;
  rules: Record<string, unknown>;
  source: 'ai' | 'heuristic';
};

const emptyRules = {
  kind: 'simple',
  pointsToWin: 11,
  winBy: 2,
  setsToWin: 1,
  maxSets: 1,
};

export default function CadastroGameTypesPage() {
  const [items, setItems] = useState<GameType[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [notes, setNotes] = useState('');
  const [rulesJson, setRulesJson] = useState(JSON.stringify(emptyRules, null, 2));
  const [explanation, setExplanation] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [editing, setEditing] = useState<GameType | null>(null);
  const [admin, setAdmin] = useState(false);

  async function load() {
    const [list, me] = await Promise.all([api<GameType[]>('/game-types'), fetchMe()]);
    setItems(list);
    setAdmin(isAdminRole(me.role));
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);

  function resetForm() {
    setEditing(null);
    setName('');
    setSlug('');
    setNotes('');
    setRulesJson(JSON.stringify(emptyRules, null, 2));
    setExplanation('');
  }

  async function suggest() {
    if (name.trim().length < 2) return;
    setSuggesting(true);
    setError('');
    try {
      const res = await api<SuggestResult>('/game-types/suggest-rules', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), notes: notes || undefined }),
      });
      setName(res.suggestedName || name);
      setSlug(res.suggestedSlug);
      setRulesJson(JSON.stringify(res.rules, null, 2));
      setExplanation(
        `${res.explanation}${res.source === 'ai' ? ' (IA)' : ' (sugestão local)'}`,
      );
      setMsg('Regras sugeridas — revise e guarde');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro na sugestão');
    } finally {
      setSuggesting(false);
    }
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    let rules: Record<string, unknown>;
    try {
      rules = JSON.parse(rulesJson) as Record<string, unknown>;
    } catch {
      setError('JSON de regras inválido');
      return;
    }
    try {
      if (editing) {
        await api(`/game-types/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: name.trim(), slug: slug.trim(), rules }),
        });
        setMsg('Modalidade atualizada');
      } else {
        await api('/game-types', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), slug: slug.trim(), rules }),
        });
        setMsg('Modalidade cadastrada');
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao guardar');
    }
  }

  async function remove(g: GameType) {
    if (!confirm(`Excluir a modalidade «${g.name}»?`)) return;
    setError('');
    setMsg('');
    try {
      await api(`/game-types/${g.id}`, { method: 'DELETE' });
      setMsg('Modalidade excluída');
      if (editing?.id === g.id) resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir');
    }
  }

  return (
    <AppShell subtitle="Tipos de jogo">
      <section className="panel">
        <div className="panel-head">
          <h2>{editing ? `Editar — ${editing.name}` : 'Cadastrar modalidade'}</h2>
          <div className="row" style={{ gap: 8 }}>
            {editing ? (
              <button className="btn secondary btn-sm" type="button" onClick={resetForm}>
                Cancelar
              </button>
            ) : null}
            <button
              className="btn btn-sm"
              type="button"
              onClick={async () => {
                try {
                  await api('/game-types/presets', { method: 'POST' });
                  setMsg('Presets atualizados');
                  await load();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Erro');
                }
              }}
            >
              Atualizar presets
            </button>
          </div>
        </div>
        <div className="panel-body pad">
          <form className="stack" onSubmit={onSave} style={{ gap: 12, maxWidth: 640 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Nome da modalidade</span>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Beach tennis"
                minLength={2}
                required
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Como se joga (se quiser)</span>
              <input
                className="input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: sets curtos, sem vantagem"
              />
            </label>
            {/* Sugestão por IA (custo por chamada): só administradores. */}
            {admin ? (
              <button
                className="btn secondary"
                type="button"
                disabled={suggesting || name.trim().length < 2}
                onClick={suggest}
              >
                {suggesting ? 'A ver as regras…' : 'Sugerir regras'}
              </button>
            ) : null}
            {explanation ? (
              <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                {explanation}
              </p>
            ) : null}
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Slug</span>
              <input
                className="input mono"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                minLength={2}
                required
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Regras (JSON)</span>
              <textarea
                className="input mono"
                style={{ minHeight: 160, fontSize: 12 }}
                value={rulesJson}
                onChange={(e) => setRulesJson(e.target.value)}
                required
              />
            </label>
            <button className="btn" type="submit">
              {editing ? 'Guardar alterações' : 'Cadastrar modalidade'}
            </button>
          </form>
          {error ? <p className="error" style={{ marginTop: 10 }}>{error}</p> : null}
          {msg ? <p className="success" style={{ marginTop: 10 }}>{msg}</p> : null}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Modalidades ({items.length})</h2>
        </div>
        <div className="panel-body">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Slug</th>
                <th>Regras</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((g) => (
                <tr key={g.id}>
                  <td style={{ fontWeight: 650 }}>{g.name}</td>
                  <td className="mono">{g.slug}</td>
                  <td>
                    <code className="mono" style={{ fontSize: 12 }}>
                      {JSON.stringify(g.rules)}
                    </code>
                  </td>
                  <td>
                    <div className="actions">
                      <button
                        className="btn secondary btn-sm"
                        type="button"
                        onClick={() => {
                          setEditing(g);
                          setName(g.name);
                          setSlug(g.slug);
                          setRulesJson(JSON.stringify(g.rules, null, 2));
                          setExplanation('');
                          setNotes('');
                        }}
                      >
                        Editar
                      </button>
                      {admin ? (
                        <button
                          className="btn secondary btn-sm"
                          type="button"
                          onClick={() => remove(g)}
                        >
                          Excluir
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
