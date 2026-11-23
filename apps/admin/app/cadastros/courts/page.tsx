'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { fetchMe } from '@/lib/me';
import { isAdminRole } from '@/lib/roles';

type GameType = { id: string; name: string };

type Court = {
  id: string;
  name: string;
  status: string;
  defaultGameTypeId?: string | null;
  tvDevice?: { connectionStatus: string } | null;
  defaultGameType?: { id: string; name: string } | null;
};

export default function CourtsCadastroPage() {
  const [courts, setCourts] = useState<Court[]>([]);
  const [gameTypes, setGameTypes] = useState<GameType[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Court | null>(null);
  const [editName, setEditName] = useState('');
  const [editGameTypeId, setEditGameTypeId] = useState('');
  const [admin, setAdmin] = useState(false);

  const load = useCallback(async () => {
    const [c, g, me] = await Promise.all([
      api<Court[]>('/courts'),
      api<GameType[]>('/game-types'),
      fetchMe(),
    ]);
    setCourts(c);
    setGameTypes(g);
    setAdmin(isAdminRole(me.role));
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
  }, [load]);

  async function createCourt(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    setSaving(true);
    try {
      await api('/courts', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setName('');
      setMsg('Quadra cadastrada');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar quadra');
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError('');
    setMsg('');
    try {
      await api(`/courts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          defaultGameTypeId: editGameTypeId || null,
        }),
      });
      setMsg('Quadra atualizada');
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao editar');
    }
  }

  async function removeCourt(c: Court) {
    if (!confirm(`Excluir a quadra «${c.name}»? Esta ação não pode ser desfeita.`)) return;
    setError('');
    setMsg('');
    try {
      await api(`/courts/${c.id}`, { method: 'DELETE' });
      setMsg('Quadra excluída');
      if (editing?.id === c.id) setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir');
    }
  }

  return (
    <AppShell subtitle="Quadras">
      <section className="panel">
        <div className="panel-head">
          <h2>Cadastrar quadra</h2>
        </div>
        <div className="panel-body pad">
          <form className="create-court-form" onSubmit={createCourt}>
            <div className="create-court-field">
              <label className="label" htmlFor="court-name">
                Nome da quadra
              </label>
              <input
                id="court-name"
                className="input"
                placeholder="Ex.: Quadra Vôlei 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                required
              />
            </div>
            <button className="btn" type="submit" disabled={saving || name.trim().length < 2}>
              {saving ? 'Salvando…' : 'Cadastrar quadra'}
            </button>
          </form>
          {error ? <p className="error" style={{ marginTop: 10 }}>{error}</p> : null}
          {msg ? <p className="success" style={{ marginTop: 10 }}>{msg}</p> : null}
        </div>
      </section>

      {editing ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Editar quadra</h2>
            <button className="btn secondary btn-sm" type="button" onClick={() => setEditing(null)}>
              Fechar
            </button>
          </div>
          <div className="panel-body pad">
            <form className="stack" onSubmit={saveEdit} style={{ gap: 12, maxWidth: 420 }}>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Nome</span>
                <input
                  className="input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  minLength={2}
                  required
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Modalidade padrão</span>
                <select
                  className="input"
                  value={editGameTypeId}
                  onChange={(e) => setEditGameTypeId(e.target.value)}
                >
                  <option value="">— Nenhuma —</option>
                  {gameTypes.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn" type="submit">
                Guardar
              </button>
            </form>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>Quadras cadastradas ({courts.length})</h2>
        </div>
        <div className="panel-body">
          {loading ? (
            <p className="muted" style={{ padding: 14 }}>
              A carregar…
            </p>
          ) : courts.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Nenhuma quadra. Cadastre a primeira acima.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Situação</th>
                    <th>TV</th>
                    <th>Modalidade</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {courts.map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 650 }}>{c.name}</td>
                      <td>
                        <span className={`badge ${c.status}`}>
                          {c.status === 'active'
                            ? 'Em jogo'
                            : c.status === 'paused'
                              ? 'Pausada'
                              : 'Livre'}
                        </span>
                      </td>
                      <td>
                        {!c.tvDevice ? (
                          <span className="badge offline">Sem vínculo</span>
                        ) : (
                          <span
                            className={`badge ${
                              c.tvDevice.connectionStatus === 'online' ? 'active' : 'offline'
                            }`}
                          >
                            {c.tvDevice.connectionStatus === 'online' ? 'Online' : 'Offline'}
                          </span>
                        )}
                      </td>
                      <td>{c.defaultGameType?.name || '—'}</td>
                      <td>
                        <div className="actions">
                          <Link className="btn secondary btn-sm" href={`/courts/${c.id}`}>
                            Operar
                          </Link>
                          <button
                            className="btn secondary btn-sm"
                            type="button"
                            onClick={() => {
                              setEditing(c);
                              setEditName(c.name);
                              setEditGameTypeId(
                                c.defaultGameTypeId || c.defaultGameType?.id || '',
                              );
                            }}
                          >
                            Editar
                          </button>
                          {admin ? (
                            <button
                              className="btn secondary btn-sm"
                              type="button"
                              onClick={() => removeCourt(c)}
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
          )}
        </div>
      </section>
    </AppShell>
  );
}
