'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { fetchMe } from '@/lib/me';
import { isAdminRole } from '@/lib/roles';
import type { LicenseInfo } from '@arenasport/shared';

type Unit = {
  id: string;
  name: string;
  address?: string | null;
  notes?: string | null;
  deviceCount?: number;
};

export default function UnitsCadastroPage() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [license, setLicense] = useState<LicenseInfo | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [admin, setAdmin] = useState(false);

  const load = useCallback(async () => {
    const [u, lic, me] = await Promise.all([
      api<Unit[]>('/units'),
      api<LicenseInfo>('/license'),
      fetchMe(),
    ]);
    setUnits(u);
    setLicense(lic);
    setAdmin(isAdminRole(me.role));
    setLoading(false);
  }, []);

  useEffect(() => {
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
  }, [load]);

  const atLimit = license ? license.usage.units >= license.maxUnits : false;

  async function createUnit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    setSaving(true);
    try {
      await api('/units', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      setName('');
      setAddress('');
      setNotes('');
      setMsg('Unidade cadastrada');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar unidade');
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
      await api(`/units/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          address: editAddress.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });
      setMsg('Unidade atualizada');
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao editar');
    }
  }

  async function removeUnit(u: Unit) {
    if (
      !confirm(
        `Excluir a unidade «${u.name}»? As TVs vinculadas ficam sem unidade e os agendamentos desta unidade são removidos.`,
      )
    )
      return;
    setError('');
    setMsg('');
    try {
      await api(`/units/${u.id}`, { method: 'DELETE' });
      setMsg('Unidade excluída');
      if (editing?.id === u.id) setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir');
    }
  }

  return (
    <AppShell subtitle="Unidades">
      <p className="muted" style={{ margin: 0 }}>
        Unidades são os locais (lojas/filiais) onde ficam as TVs. Vincule cada TV a uma unidade em
        Cadastros → TVs de divulgação.
      </p>

      {license ? (
        <p className="muted" style={{ margin: '8px 0 0' }}>
          Plano <strong>{license.plan}</strong>: {license.usage.units}/{license.maxUnits} unidades ·
          até {license.maxDevicesPerUnit} dispositivos por unidade.
          {atLimit ? ' Limite de unidades atingido.' : ''}
        </p>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>Cadastrar unidade</h2>
        </div>
        <div className="panel-body pad">
          <form className="stack" onSubmit={createUnit} style={{ gap: 12, maxWidth: 480 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Nome da unidade</span>
              <input
                className="input"
                placeholder="Ex.: Loja Centro"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                required
                disabled={atLimit}
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Endereço (opcional)</span>
              <input
                className="input"
                placeholder="Ex.: Av. Central, 100"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                disabled={atLimit}
              />
            </label>
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Observações (opcional)</span>
              <textarea
                className="input"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={atLimit}
              />
            </label>
            <button className="btn" type="submit" disabled={saving || atLimit || name.trim().length < 2}>
              {saving ? 'Salvando…' : 'Cadastrar unidade'}
            </button>
            {atLimit ? (
              <p className="error" style={{ margin: 0 }}>
                Limite do plano atingido ({license?.maxUnits} unidades). Remova uma unidade ou faça
                upgrade do plano.
              </p>
            ) : null}
          </form>
          {error ? <p className="error" style={{ marginTop: 10 }}>{error}</p> : null}
          {msg ? <p className="success" style={{ marginTop: 10 }}>{msg}</p> : null}
        </div>
      </section>

      {editing ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Editar unidade</h2>
            <button className="btn secondary btn-sm" type="button" onClick={() => setEditing(null)}>
              Fechar
            </button>
          </div>
          <div className="panel-body pad">
            <form className="stack" onSubmit={saveEdit} style={{ gap: 12, maxWidth: 480 }}>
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
                <span className="muted">Endereço</span>
                <input
                  className="input"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Observações</span>
                <textarea
                  className="input"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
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
          <h2>Unidades cadastradas ({units.length})</h2>
        </div>
        <div className="panel-body">
          {loading ? (
            <p className="muted" style={{ padding: 14 }}>
              A carregar…
            </p>
          ) : units.length === 0 ? (
            <p className="muted" style={{ padding: 14 }}>
              Nenhuma unidade. Cadastre a primeira acima.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Endereço</th>
                    <th style={{ textAlign: 'right' }}>Dispositivos</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {units.map((u) => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 650 }}>{u.name}</td>
                      <td>{u.address || '—'}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {u.deviceCount ?? 0}
                        {license ? ` / ${license.maxDevicesPerUnit}` : ''}
                      </td>
                      <td>
                        <div className="actions" style={{ justifyContent: 'flex-end' }}>
                          <button
                            className="btn secondary btn-sm"
                            type="button"
                            onClick={() => {
                              setEditing(u);
                              setEditName(u.name);
                              setEditAddress(u.address || '');
                              setEditNotes(u.notes || '');
                            }}
                          >
                            Editar
                          </button>
                          {admin ? (
                            <button
                              className="btn secondary btn-sm"
                              type="button"
                              onClick={() => removeUnit(u)}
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
