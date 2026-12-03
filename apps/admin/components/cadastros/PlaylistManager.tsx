'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';

type Media = { id: string; filename: string; mimeType: string; url: string };

type PlaylistItem = {
  kind: 'media' | 'youtube' | 'url';
  mediaAssetId?: string;
  url?: string;
  title?: string;
  durationSec?: number;
};

type Playlist = {
  id: string;
  name: string;
  tickerMessage?: string | null;
  items: PlaylistItem[] | unknown;
  isDefault?: boolean;
};

function asItems(raw: unknown): PlaylistItem[] {
  return Array.isArray(raw) ? (raw as PlaylistItem[]) : [];
}

function repairName(name: string) {
  if (!/[ÃÂ]/.test(name)) return name;
  try {
    const bytes = Uint8Array.from(name, (ch) => ch.charCodeAt(0) & 0xff);
    const fixed = new TextDecoder('utf-8').decode(bytes);
    return fixed.includes('\uFFFD') ? name : fixed;
  } catch {
    return name;
  }
}

type Mode = 'list' | 'create' | 'edit';

type Props = {
  active: boolean;
  admin?: boolean;
};

export function PlaylistManager({ active, admin = false }: Props) {
  const feedback = useSaveFeedback();
  const feedbackRef = useRef(feedback);
  feedbackRef.current = feedback;
  const [items, setItems] = useState<Playlist[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [mode, setMode] = useState<Mode>('list');
  const [name, setName] = useState('');
  const [tickerMessage, setTickerMessage] = useState('');
  const [draftItems, setDraftItems] = useState<PlaylistItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [urlDuration, setUrlDuration] = useState(12);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [list, med] = await Promise.all([
      api<Playlist[]>('/playlists'),
      api<Media[]>('/media'),
    ]);
    setItems(list.map((p) => ({ ...p, items: asItems(p.items) })));
    setMedia(med);
    setLoading(false);
    return list.map((p) => ({ ...p, items: asItems(p.items) }));
  }, []);

  useEffect(() => {
    if (!active) return;
    setLoading(true);
    load().catch((e) =>
      feedbackRef.current.error(
        e instanceof Error ? e.message : 'Erro ao carregar playlists',
      ),
    );
  }, [active, load]);

  function openCreate() {
    setMode('create');
    setEditingId(null);
    setName('');
    setTickerMessage('');
    setDraftItems([]);
    setUrlInput('');
    setUrlTitle('');
  }

  function openEdit(p: Playlist) {
    setMode('edit');
    setEditingId(p.id);
    setName(p.name);
    setTickerMessage(p.tickerMessage || '');
    setDraftItems(asItems(p.items));
    setUrlInput('');
    setUrlTitle('');
  }

  function backToList() {
    setMode('list');
    setEditingId(null);
    setName('');
    setTickerMessage('');
    setDraftItems([]);
  }

  async function setDefaultPlaylist(id: string) {
    const ok = await feedback.runAction(
      () => api(`/playlists/${id}/set-default`, { method: 'POST' }),
      'Propaganda padrão atualizada',
    );
    if (ok) await load();
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api<Playlist>('/playlists', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          items: draftItems,
          tickerMessage: tickerMessage.trim() || null,
        }),
      });
      await load();
      backToList();
      feedback.success('Playlist criada');
    } catch (err) {
      feedback.error(err instanceof Error ? err.message : 'Erro ao criar playlist');
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    setSaving(true);
    try {
      await api(`/playlists/${editingId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          items: draftItems,
          tickerMessage: tickerMessage.trim() || null,
        }),
      });
      await load();
      backToList();
      feedback.success('Playlist guardada');
    } catch (err) {
      feedback.error(err instanceof Error ? err.message : 'Erro ao guardar playlist');
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('Excluir esta playlist?')) return;
    const ok = await feedback.runAction(
      () => api(`/playlists/${id}`, { method: 'DELETE' }),
      'Playlist removida',
    );
    if (!ok) return;
    if (editingId === id) backToList();
    await load();
  }

  function addMediaTo(id: string) {
    if (draftItems.some((i) => i.kind === 'media' && i.mediaAssetId === id)) return;
    const m = media.find((x) => x.id === id);
    setDraftItems((prev) => [
      ...prev,
      {
        kind: 'media',
        mediaAssetId: id,
        title: repairName(m?.filename || 'Vídeo'),
        durationSec: 12,
      },
    ]);
  }

  function addUrl() {
    const url = urlInput.trim();
    if (!url) return;
    const isYt = /youtu\.?be|youtube\.com/i.test(url);
    setDraftItems((prev) => [
      ...prev,
      {
        kind: isYt ? 'youtube' : 'url',
        url,
        title: urlTitle.trim() || (isYt ? 'YouTube' : url),
        durationSec: Math.max(3, urlDuration || 12),
      },
    ]);
    setUrlInput('');
    setUrlTitle('');
  }

  function itemLabel(it: PlaylistItem) {
    if (it.kind === 'media') {
      const m = media.find((x) => x.id === it.mediaAssetId);
      return repairName(m?.filename || it.title || it.mediaAssetId || 'Mídia');
    }
    return it.title || it.url || it.kind;
  }

  function kindLabel(kind: PlaylistItem['kind']) {
    if (kind === 'media') return 'Vídeo';
    if (kind === 'youtube') return 'YouTube';
    return 'URL';
  }

  function itemList() {
    return (
      <div>
        <p className="muted" style={{ margin: '0 0 8px' }}>
          Itens ({draftItems.length}) — vídeos enviados e YouTube juntos
        </p>
        {draftItems.length === 0 ? (
          <p className="muted">Ainda sem itens. Escolha um vídeo enviado ou cole um link do YouTube.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
            {draftItems.map((it, idx) => (
              <li
                key={`${it.kind}-${it.mediaAssetId || it.url}-${idx}`}
                className="row"
                style={{
                  gap: 8,
                  alignItems: 'center',
                  padding: 8,
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span className="badge">{kindLabel(it.kind)}</span>
                <span style={{ flex: 1, minWidth: 120 }}>{itemLabel(it)}</span>
                <label className="row" style={{ gap: 4, alignItems: 'center' }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    seg
                  </span>
                  <input
                    className="input"
                    type="number"
                    min={3}
                    max={86400}
                    style={{ width: 80 }}
                    value={it.durationSec ?? 12}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 12;
                      setDraftItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, durationSec: v } : x)),
                      );
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="btn secondary btn-sm"
                  onClick={() =>
                    setDraftItems((prev) => {
                      const next = [...prev];
                      const j = idx - 1;
                      if (j < 0) return prev;
                      [next[idx], next[j]] = [next[j], next[idx]];
                      return next;
                    })
                  }
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn secondary btn-sm"
                  onClick={() =>
                    setDraftItems((prev) => {
                      const next = [...prev];
                      const j = idx + 1;
                      if (j >= next.length) return prev;
                      [next[idx], next[j]] = [next[j], next[idx]];
                      return next;
                    })
                  }
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="btn secondary btn-sm"
                  onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Remover
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  function sourcePickers() {
    return (
      <>
        <div className="stack" style={{ gap: 8 }}>
          <span className="muted">Vídeo enviado (aba Biblioteca)</span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {media.map((m) => (
              <button
                key={m.id}
                type="button"
                className="btn secondary btn-sm"
                onClick={() => addMediaTo(m.id)}
              >
                + {repairName(m.filename)}
              </button>
            ))}
            {media.length === 0 ? (
              <span className="muted">Envie um vídeo na aba Biblioteca primeiro.</span>
            ) : null}
          </div>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <span className="muted">YouTube ou outro link</span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input
              className="input"
              placeholder="https://youtube.com/watch?v=… ou /live/…"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              style={{ flex: '1 1 240px' }}
            />
            <input
              className="input"
              placeholder="Título (opcional)"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              style={{ flex: '0 1 160px' }}
            />
            <input
              className="input"
              type="number"
              min={3}
              title="Duração em segundos"
              value={urlDuration}
              onChange={(e) => setUrlDuration(Number(e.target.value) || 12)}
              style={{ width: 90 }}
            />
            <button className="btn secondary" type="button" onClick={() => addUrl()}>
              Adicionar
            </button>
          </div>
        </div>
      </>
    );
  }

  function editorForm(submit: (e: FormEvent) => void, submitLabel: string, submitBusyLabel: string) {
    return (
      <form className="stack" onSubmit={submit} style={{ gap: 14 }}>
        <div style={{ background: 'rgba(247, 147, 30, 0.12)', border: '1px solid var(--accent)', padding: '10px 14px', borderRadius: 8, fontSize: '0.9rem', color: 'var(--text)' }}>
          ⚠️ <strong>Atenção:</strong> As alterações salvas serão aplicadas <strong>imediatamente na TV</strong> (sincronização em tempo real).
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Na mesma playlist pode juntar vídeos já enviados e links do YouTube.
        </p>
        <label className="stack" style={{ gap: 4 }}>
          <span className="muted">Nome</span>
          <input
            className="input"
            placeholder="Nome da playlist"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={1}
          />
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <span className="muted">
            Faixa informativa (rodapé na TV desta playlist) — uma linha por mensagem, ou
            separe com | ou dois espaços
          </span>
          <textarea
            className="input"
            rows={4}
            value={tickerMessage}
            onChange={(e) => setTickerMessage(e.target.value)}
            placeholder={'Promoções da semana\nHorário: 8h–23h'}
          />
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            Só aparece na TV da quadra em modo propaganda (sem horário), quando esta playlist
            está a passar. Com horário, usa a faixa da quadra em Operação → Layout.
          </span>
        </label>
        {itemList()}
        {sourcePickers()}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? submitBusyLabel : submitLabel}
          </button>
          <button className="btn secondary" type="button" onClick={backToList}>
            Voltar à lista
          </button>
        </div>
      </form>
    );
  }

  if (!active) return null;

  if (mode === 'create') {
    return (
      <section className="panel" style={{ marginTop: 12 }}>
        <div className="panel-head">
          <h2>Nova playlist</h2>
        </div>
        <div className="panel-body pad">{editorForm(onCreate, 'Criar playlist', 'A criar…')}</div>
      </section>
    );
  }

  if (mode === 'edit') {
    return (
      <section className="panel" style={{ marginTop: 12 }}>
        <div className="panel-head">
          <h2>Editar playlist</h2>
          <button className="btn secondary btn-sm" type="button" onClick={backToList}>
            Voltar à lista
          </button>
        </div>
        <div className="panel-body pad">{editorForm(saveEdit, 'Guardar playlist', 'A guardar…')}</div>
      </section>
    );
  }

  const defaultPlaylist = items.find((p) => p.isDefault);

  return (
    <section className="panel" style={{ marginTop: 12 }}>
      <div className="panel-head">
        <div>
          <h2>Playlists ({items.length})</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
            {defaultPlaylist ? (
              <>
                Propaganda padrão: <strong>{defaultPlaylist.name}</strong> — usada na TV da quadra
                (modo vídeo) e nas TVs de divulgação sem playlist própria.
              </>
            ) : (
              <>Defina uma propaganda padrão para quadras e recepção sem playlist específica.</>
            )}
          </p>
        </div>
        <button className="btn btn-sm" type="button" onClick={openCreate}>
          Nova playlist
        </button>
      </div>
      <div className="panel-body">
        {loading ? (
          <p className="muted" style={{ padding: 14 }}>
            A carregar…
          </p>
        ) : items.length === 0 ? (
          <div style={{ padding: 14 }}>
            <p className="muted" style={{ margin: '0 0 12px' }}>
              Ainda sem playlists.
            </p>
            <button className="btn btn-sm" type="button" onClick={openCreate}>
              Nova playlist
            </button>
          </div>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Itens</th>
                <th>Padrão</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id} style={editingId === p.id ? { background: 'var(--surface-2, rgb(0 0 0 / 4%))' } : undefined}>
                  <td>
                    {p.name}
                    {p.isDefault ? <span className="erp-tag erp-tag-accent">Padrão</span> : null}
                  </td>
                  <td>{asItems(p.items).length}</td>
                  <td>
                    {p.isDefault ? (
                      <span className="muted" style={{ fontSize: '0.85rem' }}>
                        Ativa
                      </span>
                    ) : admin ? (
                      <button
                        className="btn secondary btn-sm"
                        type="button"
                        onClick={() => setDefaultPlaylist(p.id)}
                      >
                        Usar como padrão
                      </button>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn secondary btn-sm" type="button" onClick={() => openEdit(p)}>
                      Editar
                    </button>{' '}
                    <button className="btn secondary btn-sm" type="button" onClick={() => remove(p.id)}>
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
