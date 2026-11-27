'use client';

import { FormEvent, Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { PlaylistManager } from '@/components/cadastros/PlaylistManager';
import { API_URL, api, authHeaders } from '@/lib/api';
import { IS_SIGNAGE } from '@/lib/brand';
import { fetchMe } from '@/lib/me';
import { isAdminRole } from '@/lib/roles';

type Media = {
  id: string;
  filename: string;
  mimeType: string;
  url: string;
  sourceUrl?: string | null;
  storageProvider?: string;
};

type Tab = 'library' | 'playlists';

function CadastroMediaContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  // Em signage, Playlists é a aba inicial: é por onde o conteúdo da TV é montado;
  // a Biblioteca (arquivos) fica em `?tab=library`. Em arena a ordem é a antiga.
  const requested = searchParams.get('tab');
  const tab: Tab = IS_SIGNAGE
    ? requested === 'library'
      ? 'library'
      : 'playlists'
    : requested === 'playlists'
      ? 'playlists'
      : 'library';
  const tabOrder: Tab[] = IS_SIGNAGE ? ['playlists', 'library'] : ['library', 'playlists'];

  const [items, setItems] = useState<Media[]>([]);
  const feedback = useSaveFeedback();
  const feedbackRef = useRef(feedback);
  feedbackRef.current = feedback;
  const [url, setUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [admin, setAdmin] = useState(false);

  function selectTab(next: Tab) {
    router.replace(`/cadastros/media?tab=${next}`);
  }

  async function load() {
    const [list, me] = await Promise.all([api<Media[]>('/media'), fetchMe()]);
    setItems(list);
    setAdmin(isAdminRole(me.role));
  }

  useEffect(() => {
    fetchMe()
      .then((me) => setAdmin(isAdminRole(me.role)))
      .catch(() => setAdmin(false));
  }, []);

  useEffect(() => {
    if (tab !== 'library') return;
    load().catch((e) => feedbackRef.current.error(e.message));
  }, [tab]);

  async function onUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    try {
      const res = await fetch(`${API_URL}/api/media/upload`, {
        method: 'POST',
        headers: authHeaders(),
        body: fd,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Falha no upload');
      }
      feedback.success('Arquivo enviado');
      form.reset();
      await load();
    } catch (err) {
      feedback.error(err instanceof Error ? err.message : 'Erro no upload');
    }
  }

  async function onImportUrl(e: FormEvent) {
    e.preventDefault();
    setImporting(true);
    try {
      await api('/media/from-url', {
        method: 'POST',
        body: JSON.stringify({ url: url.trim() }),
      });
      setUrl('');
      feedback.success('Mídia importada da URL');
      await load();
    } catch (err) {
      feedback.error(err instanceof Error ? err.message : 'Erro ao importar');
    } finally {
      setImporting(false);
    }
  }

  async function replaceFile(id: string, file: File) {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch(`${API_URL}/api/media/${id}/file`, {
        method: 'PUT',
        headers: authHeaders(),
        body: fd,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Falha ao atualizar');
      }
      feedback.success('Arquivo atualizado');
      await load();
    } catch (err) {
      feedback.error(err instanceof Error ? err.message : 'Erro');
    }
  }

  async function remove(m: Media) {
    if (!confirm(`Excluir «${m.filename}»?`)) return;
    try {
      await api(`/media/${m.id}`, { method: 'DELETE' });
      feedback.success('Mídia excluída');
      await load();
    } catch (err) {
      feedback.error(err instanceof Error ? err.message : 'Erro ao excluir');
    }
  }

  return (
    <AppShell subtitle="Vídeos">
      <p className="muted" style={{ margin: 0 }}>
        Biblioteca de ficheiros e playlists para a TV da quadra e da recepção. Armazenamento em{' '}
        <Link href="/settings#midia">Configuração → Mídia</Link>.
      </p>
      <div className="erp-segment-tabs" style={{ marginTop: 8 }}>
        {tabOrder.map((t) => (
          <button
            key={t}
            type="button"
            className={tab === t ? 'btn btn-sm' : 'btn secondary btn-sm'}
            onClick={() => selectTab(t)}
          >
            {t === 'playlists' ? 'Playlists' : 'Biblioteca'}
          </button>
        ))}
      </div>

      {tab === 'library' ? (
        <>
          <section className="panel" style={{ marginTop: 12 }}>
            <div className="panel-head">
              <h2>Carregar ficheiro</h2>
            </div>
            <div className="panel-body pad">
              <form className="row" onSubmit={onUpload} style={{ flexWrap: 'wrap', gap: 8 }}>
                <input
                  className="input"
                  style={{ width: 280 }}
                  type="file"
                  name="file"
                  accept="video/*,image/*"
                  required
                />
                <button className="btn btn-sm" type="submit">
                  Enviar
                </button>
              </form>
            </div>
          </section>

          {/* Importar de URL (download pelo servidor): só administradores. */}
          {admin ? (
          <section className="panel">
            <div className="panel-head">
              <h2>Importar de URL</h2>
            </div>
            <div className="panel-body pad">
              <form className="row" onSubmit={onImportUrl} style={{ flexWrap: 'wrap', gap: 8 }}>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 240 }}
                  type="url"
                  placeholder="https://…"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  required
                />
                <button className="btn btn-sm" type="submit" disabled={importing}>
                  {importing ? 'A importar…' : 'Importar'}
                </button>
              </form>
            </div>
          </section>
          ) : null}

          <section className="panel">
            <div className="panel-head">
              <h2>Biblioteca ({items.length})</h2>
            </div>
            <div className="panel-body">
              {items.length === 0 ? (
                <p className="muted" style={{ padding: 14 }}>
                  Nenhum arquivo cadastrado.
                </p>
              ) : (
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Arquivo</th>
                      <th>Tipo</th>
                      <th>Origem</th>
                      <th style={{ textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((m) => (
                      <tr key={m.id}>
                        <td style={{ fontWeight: 650 }}>{m.filename}</td>
                        <td className="mono">{m.mimeType}</td>
                        <td className="mono muted" style={{ fontSize: 12 }}>
                          {m.storageProvider || 'local'}
                          {m.sourceUrl ? ' · URL' : ''}
                        </td>
                        <td>
                          <div className="actions" style={{ flexWrap: 'wrap' }}>
                            <a
                              className="btn secondary btn-sm"
                              href={m.url.startsWith('http') ? m.url : `${API_URL}${m.url}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Abrir
                            </a>
                            <label className="btn secondary btn-sm" style={{ cursor: 'pointer' }}>
                              Atualizar
                              <input
                                type="file"
                                accept="video/*,image/*"
                                hidden
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void replaceFile(m.id, f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {admin ? (
                              <button
                                className="btn secondary btn-sm"
                                type="button"
                                onClick={() => remove(m)}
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
        </>
      ) : null}

      <PlaylistManager active={tab === 'playlists'} admin={admin} />
    </AppShell>
  );
}

export default function CadastroMediaPage() {
  return (
    <Suspense
      fallback={
        <AppShell subtitle="Vídeos">
          <p className="muted">A carregar…</p>
        </AppShell>
      }
    >
      <CadastroMediaContent />
    </Suspense>
  );
}
