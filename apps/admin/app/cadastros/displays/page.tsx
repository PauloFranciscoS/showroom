'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import { fetchMe } from '@/lib/me';
import { isAdminRole } from '@/lib/roles';

type Display = {
  id: string;
  name: string;
  connectionStatus: string;
  lastSeenAt?: string | null;
  message?: string | null;
  playlist: string[] | unknown;
  playlistId?: string | null;
  unitId?: string | null;
  unit?: { id: string; name: string } | null;
  deviceToken?: string | null;
  withAudio?: boolean;
};

type PlaylistOpt = { id: string; name: string };
type UnitOpt = { id: string; name: string };

export default function DisplaysPage() {
  const [items, setItems] = useState<Display[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistOpt[]>([]);
  const [units, setUnits] = useState<UnitOpt[]>([]);
  const [name, setName] = useState('');
  const [newUnitId, setNewUnitId] = useState('');
  const [pairCode, setPairCode] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const feedback = useSaveFeedback();
  const [editing, setEditing] = useState<Display | null>(null);
  const [editName, setEditName] = useState('');
  const [editMessage, setEditMessage] = useState('');
  const [editPlaylistId, setEditPlaylistId] = useState('');
  const [editUnitId, setEditUnitId] = useState('');
  const [editWithAudio, setEditWithAudio] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Display | null>(null);
  const [adminPassword, setAdminPassword] = useState('');
  const [admin, setAdmin] = useState(false);

  const load = useCallback(async () => {
    const [list, pls, uns, me] = await Promise.all([
      api<Display[]>('/displays'),
      api<PlaylistOpt[]>('/playlists'),
      api<UnitOpt[]>('/units'),
      fetchMe(),
    ]);
    setItems(
      list.map((d) => ({
        ...d,
        playlist: Array.isArray(d.playlist) ? d.playlist : [],
      })),
    );
    setPlaylists(pls);
    setUnits(uns);
    setAdmin(isAdminRole(me.role));
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api('/displays', {
        method: 'POST',
        body: JSON.stringify({ name, unitId: newUnitId || undefined }),
      });
      setName('');
      setNewUnitId('');
      feedback.success('Ecrã criado — vincule o código da TV');
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro';
      setError(message);
      feedback.error(message);
    }
  }

  async function pair(id: string) {
    setError('');
    try {
      await api(`/displays/${id}/pair`, {
        method: 'POST',
        body: JSON.stringify({ code: (pairCode[id] || '').toUpperCase() }),
      });
      feedback.success('TV de divulgação vinculada');
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao vincular';
      setError(message);
      feedback.error(message);
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError('');
    try {
      await api(`/displays/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          message: editMessage || null,
          playlistId: editPlaylistId || null,
          unitId: editUnitId || null,
          withAudio: editWithAudio,
        }),
      });
      setEditing(null);
      feedback.success('TV atualizada');
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro';
      setError(message);
      feedback.error(message);
    }
  }

  async function confirmDelete(e: FormEvent) {
    e.preventDefault();
    if (!deleteTarget) return;
    setError('');
    try {
      await api(`/displays/${deleteTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({
          adminPassword: deleteTarget.deviceToken ? adminPassword : undefined,
        }),
      });
      feedback.success('TV excluída');
      setDeleteTarget(null);
      setAdminPassword('');
      if (editing?.id === deleteTarget.id) setEditing(null);
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao excluir';
      setError(message);
      feedback.error(message);
    }
  }

  return (
    <AppShell subtitle="TVs de divulgação">
      <p className="muted" style={{ margin: 0 }}>
        Abra a TV em <code className="mono">https://tv-arena.pfstech.com.br</code> (com ou sem{' '}
        <code className="mono">?mode=display</code> — após vincular, ela entra no modo certo
        sozinha), anote o código e vincule abaixo. Excluir uma TV já vinculada exige senha de
        administrador.
      </p>
      {error ? <p className="error">{error}</p> : null}

      <section className="panel">
        <div className="panel-head">
          <h2>Novo ecrã</h2>
        </div>
        <div className="panel-body pad">
          <form className="create-court-form" onSubmit={onCreate}>
            <input
              className="input"
              placeholder="Ex.: Lobby recepção"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              required
            />
            <select
              className="input"
              value={newUnitId}
              onChange={(e) => setNewUnitId(e.target.value)}
              aria-label="Unidade"
            >
              <option value="">Sem unidade</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <button className="btn" type="submit">
              Criar
            </button>
          </form>
          {units.length === 0 ? (
            <p className="muted" style={{ margin: '8px 0 0', fontSize: '0.85rem' }}>
              Nenhuma unidade cadastrada. Crie em Cadastros → Unidades para vincular a TV a um local.
            </p>
          ) : null}
        </div>
      </section>

      {deleteTarget ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Excluir — {deleteTarget.name}</h2>
            <button
              className="btn secondary btn-sm"
              type="button"
              onClick={() => {
                setDeleteTarget(null);
                setAdminPassword('');
              }}
            >
              Cancelar
            </button>
          </div>
          <div className="panel-body pad">
            <form className="stack" onSubmit={confirmDelete} style={{ gap: 12, maxWidth: 420 }}>
              <p className="muted" style={{ margin: 0 }}>
                {deleteTarget.deviceToken
                  ? 'Esta TV está vinculada. Informe a senha de um administrador para confirmar.'
                  : 'Confirme a exclusão deste ecrã.'}
              </p>
              {deleteTarget.deviceToken ? (
                <label className="stack" style={{ gap: 4 }}>
                  <span className="muted">Senha do administrador</span>
                  <input
                    className="input"
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                </label>
              ) : null}
              <button className="btn" type="submit">
                Confirmar exclusão
              </button>
            </form>
          </div>
        </section>
      ) : null}

      {editing ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Editar — {editing.name}</h2>
            <button className="btn secondary btn-sm" type="button" onClick={() => setEditing(null)}>
              Fechar
            </button>
          </div>
          <div className="panel-body pad">
            <form className="stack" onSubmit={saveEdit} style={{ gap: 12 }}>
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
                <span className="muted">Mensagem na faixa</span>
                <textarea
                  className="input"
                  rows={4}
                  value={editMessage}
                  onChange={(e) => setEditMessage(e.target.value)}
                  placeholder={'Uma linha por mensagem\nA faixa passa cada linha'}
                />
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Cada linha passa na faixa. Dois espaços ou | também separam.
                </span>
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Unidade</span>
                <select
                  className="input"
                  value={editUnitId}
                  onChange={(e) => setEditUnitId(e.target.value)}
                >
                  <option value="">Sem unidade</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Playlist</span>
                <select
                  className="input"
                  value={editPlaylistId}
                  onChange={(e) => setEditPlaylistId(e.target.value)}
                >
                  <option value="">Sem playlist</option>
                  {playlists.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Um agendamento ativo na unidade tem prioridade sobre esta playlist. Crie playlists
                  em Cadastros → Mídia.
                </span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editWithAudio}
                  onChange={(e) => setEditWithAudio(e.target.checked)}
                />
                <span>Reproduzir com som (Áudio ligado)</span>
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
          <h2>Ecrãs ({items.length})</h2>
        </div>
        <div className="panel-body">
          {items.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Nenhum ecrã de divulgação.
            </p>
          ) : (
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Unidade</th>
                  <th>Estado</th>
                  <th>Vínculo</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id}>
                    <td style={{ fontWeight: 650 }}>{d.name}</td>
                    <td>{d.unit?.name || <span className="muted">—</span>}</td>
                    <td>
                      <span
                        className={`badge ${
                          d.connectionStatus === 'online' ? 'active' : 'offline'
                        }`}
                      >
                        {d.connectionStatus === 'online' ? 'Online' : 'Offline'}
                      </span>
                    </td>
                    <td className="mono">{d.deviceToken ? 'Vinculada' : 'Sem TV'}</td>
                    <td>
                      <div className="actions" style={{ flexWrap: 'wrap' }}>
                        {!d.deviceToken ? (
                          <>
                            <input
                              className="input"
                              style={{ width: 100, padding: '6px 8px' }}
                              placeholder="Código"
                              value={pairCode[d.id] || ''}
                              onChange={(e) =>
                                setPairCode((p) => ({ ...p, [d.id]: e.target.value }))
                              }
                            />
                            <button
                              className="btn btn-sm"
                              type="button"
                              onClick={() => pair(d.id)}
                            >
                              Vincular
                            </button>
                          </>
                        ) : (
                          <button
                            className="btn secondary btn-sm"
                            type="button"
                            onClick={async () => {
                              await api(`/displays/${d.id}/unpair`, { method: 'POST' });
                              await load();
                            }}
                          >
                            Desvincular
                          </button>
                        )}
                        <button
                          className="btn secondary btn-sm"
                          type="button"
                          onClick={() => {
                            setEditing(d);
                            setEditName(d.name);
                            setEditMessage(d.message || '');
                            setEditPlaylistId(d.playlistId || '');
                            setEditUnitId(d.unitId || d.unit?.id || '');
                            setEditWithAudio(d.withAudio ?? true);
                          }}
                        >
                          Editar
                        </button>
                        {admin ? (
                          <button
                            className="btn secondary btn-sm"
                            type="button"
                            onClick={() => {
                              setDeleteTarget(d);
                              setAdminPassword('');
                            }}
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
          )}
        </div>
      </section>
    </AppShell>
  );
}
