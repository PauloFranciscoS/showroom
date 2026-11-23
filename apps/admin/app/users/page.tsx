'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { fetchMe, type Me } from '@/lib/me';

type UserRole = 'owner' | 'admin' | 'operator';

type User = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
};

function roleLabel(role: UserRole) {
  if (role === 'operator') return 'Usuário';
  return 'Administrador';
}

/** Valores enviados à API: Administrador → admin (exceto owner existente). */
function roleOptionsForCreate(): Array<{ value: UserRole; label: string }> {
  return [
    { value: 'operator', label: 'Usuário' },
    { value: 'admin', label: 'Administrador' },
  ];
}

function roleOptionsForEdit(current: UserRole): Array<{ value: UserRole; label: string }> {
  if (current === 'owner') {
    return [
      { value: 'owner', label: 'Administrador (owner)' },
      { value: 'admin', label: 'Administrador' },
      { value: 'operator', label: 'Usuário' },
    ];
  }
  return roleOptionsForCreate();
}

export default function UsersPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('operator');

  const load = useCallback(async () => {
    const profile = await fetchMe();
    if (profile.role !== 'owner' && profile.role !== 'admin') {
      router.replace('/dashboard');
      return;
    }
    setMe(profile);
    setUsers(await api<User[]>('/users'));
    setLoading(false);
  }, [router]);

  useEffect(() => {
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
  }, [load]);

  useEffect(() => {
    if (loading) return;
    if (typeof window === 'undefined') return;
    if (window.location.hash !== '#novo') return;
    const el = document.getElementById('novo');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const emailInput = document.getElementById('user-email') as HTMLInputElement | null;
    emailInput?.focus();
  }, [loading]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    setSaving(true);
    try {
      await api<User>('/users', {
        method: 'POST',
        body: JSON.stringify({ email, name, password, role }),
      });
      setMsg('Usuário criado');
      setEmail('');
      setName('');
      setPassword('');
      setRole('operator');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar');
    } finally {
      setSaving(false);
    }
  }

  function startEdit(u: User) {
    setEditing(u);
    setEditName(u.name);
    setEditRole(u.role);
    setEditPassword('');
    setError('');
    setMsg('');
  }

  async function onUpdate(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError('');
    setMsg('');
    setSaving(true);
    try {
      const body: { name: string; role: UserRole; password?: string } = {
        name: editName,
        role: editRole,
      };
      if (editPassword.trim()) body.password = editPassword;
      await api<User>(`/users/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setMsg('Usuário atualizado');
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(u: User) {
    if (!confirm(`Remover ${u.name} (${u.email})?`)) return;
    setError('');
    setMsg('');
    try {
      await api(`/users/${u.id}`, { method: 'DELETE' });
      setMsg('Usuário removido');
      if (editing?.id === u.id) setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover');
    }
  }

  if (loading) {
    return (
      <AppShell subtitle="Usuários">
        <p className="muted">A carregar…</p>
      </AppShell>
    );
  }

  return (
    <AppShell
      subtitle="Usuários"
      establishmentName={me?.establishment.name}
      userName={me?.name}
    >
      <section id="novo" className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <h2>{editing ? 'Editar usuário' : 'Novo usuário'}</h2>
        </div>
        <div className="panel-body" style={{ padding: 14 }}>
          {error ? <p className="error">{error}</p> : null}
          {msg ? <p className="success">{msg}</p> : null}

          {editing ? (
            <form className="stack" onSubmit={onUpdate} style={{ gap: 12, maxWidth: 480 }}>
              <p className="muted mono">{editing.email}</p>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Nome</span>
                <input
                  className="input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  minLength={2}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Perfil</span>
                <select
                  className="input"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                >
                  {roleOptionsForEdit(editing.role).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Nova senha (opcional)</span>
                <input
                  className="input"
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  minLength={6}
                  autoComplete="new-password"
                />
              </label>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn" type="submit" disabled={saving}>
                  Guardar
                </button>
                <button
                  className="btn secondary"
                  type="button"
                  onClick={() => setEditing(null)}
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <form className="stack" onSubmit={onCreate} style={{ gap: 12, maxWidth: 480 }}>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">E-mail</span>
                <input
                  id="user-email"
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="off"
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Nome</span>
                <input
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Senha</span>
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete="new-password"
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Perfil</span>
                <select
                  className="input"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                >
                  {roleOptionsForCreate().map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn" type="submit" disabled={saving}>
                Criar usuário
              </button>
            </form>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Contas do estabelecimento</h2>
        </div>
        <div className="panel-body">
          {users.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Nenhum usuário.
            </p>
          ) : (
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>E-mail</th>
                  <th>Perfil</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 650 }}>{u.name}</td>
                    <td className="mono">{u.email}</td>
                    <td>{roleLabel(u.role)}</td>
                    <td>
                      <div className="actions">
                        <button
                          className="btn secondary btn-sm"
                          type="button"
                          onClick={() => startEdit(u)}
                        >
                          Editar
                        </button>
                        <button
                          className="btn secondary btn-sm"
                          type="button"
                          disabled={u.id === me?.id}
                          onClick={() => onDelete(u)}
                        >
                          Remover
                        </button>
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
