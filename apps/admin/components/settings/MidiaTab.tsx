'use client';

import { FormEvent, useState } from 'react';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import type { MediaConfig, SettingsEstTabProps } from './types';

export function MidiaTab({ est, active, setError, reportError }: SettingsEstTabProps) {
  const feedback = useSaveFeedback();
  const [mediaConfig, setMediaConfig] = useState<MediaConfig>(
    (est.mediaConfig as MediaConfig) || { provider: 'local' },
  );
  const [testingMedia, setTestingMedia] = useState(false);
  const [mediaErrors, setMediaErrors] = useState<Record<string, string>>({});

  async function onSaveMidia(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const saved = await api<{ mediaConfig: MediaConfig }>('/establishments/me', {
        method: 'PATCH',
        body: JSON.stringify({ mediaConfig }),
      });
      if (saved.mediaConfig) setMediaConfig(saved.mediaConfig as MediaConfig);
      feedback.success('Configuração de mídia guardada');
    } catch (err) {
      reportError(err);
    }
  }

  function clearMediaField(key: string) {
    setMediaErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function mediaInputClass(key: string, extra = 'input mono') {
    return mediaErrors[key] ? `${extra} input-invalid` : extra;
  }

  async function testMedia() {
    setTestingMedia(true);
    setError('');
    setMediaErrors({});
    try {
      await api('/establishments/me', {
        method: 'PATCH',
        body: JSON.stringify({ mediaConfig }),
      });
      const res = await api<{ ok: boolean; detail: string }>('/media/test-connection', {
        method: 'POST',
      });
      feedback.success(res.detail || 'Ligação OK');
    } catch (err) {
      const fields = (err as { fields?: Record<string, string> }).fields;
      if (fields && Object.keys(fields).length) {
        setMediaErrors(fields);
        reportError('Corrija os campos marcados a vermelho.');
        const first = Object.keys(fields)[0];
        document.getElementById(`media-field-${first}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      } else {
        reportError(err, 'Falha no teste');
      }
    } finally {
      setTestingMedia(false);
    }
  }

  if (!active) return null;

  return (
    <section className="panel" style={{ marginTop: 12 }} id="midia">
      <div className="panel-head">
        <h2>Armazenamento de mídia</h2>
      </div>
      <div className="panel-body pad">
        <form className="stack" onSubmit={onSaveMidia} style={{ gap: 14, maxWidth: 560 }}>
          <label className="stack" style={{ gap: 4 }}>
            <span className="muted">Provedor</span>
            <select
              className="input"
              value={mediaConfig.provider}
              onChange={(e) =>
                setMediaConfig((p) => ({
                  ...p,
                  provider: e.target.value as MediaConfig['provider'],
                }))
              }
            >
              <option value="local">Pasta local do servidor</option>
              <option value="network">Pasta compartilhada na rede</option>
              <option value="s3">Amazon S3 (ou compatível)</option>
              <option value="cloudflare">Cloudflare R2 / pasta pública</option>
              <option value="gdrive">Google Drive</option>
            </select>
          </label>

          {mediaConfig.provider === 'local' ? (
            <label className="stack" style={{ gap: 4 }}>
              <span className="muted">Caminho local</span>
              <input
                className="input mono"
                placeholder="/var/arenasport/media"
                value={mediaConfig.localPath || ''}
                onChange={(e) =>
                  setMediaConfig((p) => ({ ...p, localPath: e.target.value }))
                }
              />
            </label>
          ) : null}

          {mediaConfig.provider === 'network' ? (
            <>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                No Docker/Coolify o caminho tem de estar montado no contentor (volume/CIFS). As
                credenciais abaixo documentam o utilizador da partilha; o teste valida
                leitura/escrita no path.
              </p>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Caminho de rede (montado no servidor)</span>
                <input
                  className="input mono"
                  placeholder="//servidor/share/videos ou /mnt/share"
                  value={mediaConfig.networkPath || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({ ...p, networkPath: e.target.value }))
                  }
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Autenticação</span>
                <select
                  className="input"
                  value={mediaConfig.networkAuthMode || 'guest'}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      networkAuthMode: e.target.value as 'guest' | 'credentials',
                    }))
                  }
                >
                  <option value="guest">Guest (sem utilizador)</option>
                  <option value="credentials">Utilizador específico</option>
                </select>
              </label>
              {(mediaConfig.networkAuthMode || 'guest') === 'credentials' ? (
                <>
                  <label className="stack" style={{ gap: 4 }}>
                    <span className="muted">Domínio (opcional)</span>
                    <input
                      className="input"
                      value={mediaConfig.networkDomain || ''}
                      onChange={(e) =>
                        setMediaConfig((p) => ({ ...p, networkDomain: e.target.value }))
                      }
                    />
                  </label>
                  <label className="stack" style={{ gap: 4 }}>
                    <span className="muted">Utilizador</span>
                    <input
                      className="input"
                      value={mediaConfig.networkUsername || ''}
                      onChange={(e) =>
                        setMediaConfig((p) => ({ ...p, networkUsername: e.target.value }))
                      }
                      autoComplete="off"
                    />
                  </label>
                  <label className="stack" style={{ gap: 4 }}>
                    <span className="muted">Senha</span>
                    <input
                      className="input"
                      type="password"
                      value={mediaConfig.networkPassword || ''}
                      onChange={(e) =>
                        setMediaConfig((p) => ({ ...p, networkPassword: e.target.value }))
                      }
                      placeholder="••••••••"
                      autoComplete="new-password"
                    />
                  </label>
                </>
              ) : null}
            </>
          ) : null}

          {mediaConfig.provider === 'cloudflare' ? (
            <>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                Use os mesmos nomes do painel da Cloudflare (R2 → Manage R2 API Tokens / Bucket
                Settings). Cole cada valor no campo correspondente.
              </p>
              <label className="stack" id="media-field-accountId" style={{ gap: 4 }}>
                <span className="muted">Account ID</span>
                <input
                  className={mediaInputClass('accountId')}
                  placeholder="ID da conta (32 caracteres hexadecimais)"
                  value={mediaConfig.cloudflare?.accountId || ''}
                  onChange={(e) => {
                    clearMediaField('accountId');
                    setMediaConfig((p) => ({
                      ...p,
                      cloudflare: { ...p.cloudflare, accountId: e.target.value },
                    }));
                  }}
                />
                {mediaErrors.accountId ? (
                  <span className="field-error">{mediaErrors.accountId}</span>
                ) : null}
              </label>
              <label className="stack" id="media-field-accessKeyId" style={{ gap: 4 }}>
                <span className="muted">Access Key ID</span>
                <input
                  className={mediaInputClass('accessKeyId')}
                  placeholder="ID da chave de acesso (token R2)"
                  value={mediaConfig.cloudflare?.accessKeyId || ''}
                  onChange={(e) => {
                    clearMediaField('accessKeyId');
                    setMediaConfig((p) => ({
                      ...p,
                      cloudflare: { ...p.cloudflare, accessKeyId: e.target.value },
                    }));
                  }}
                />
                {mediaErrors.accessKeyId ? (
                  <span className="field-error">{mediaErrors.accessKeyId}</span>
                ) : null}
              </label>
              <label className="stack" id="media-field-secretAccessKey" style={{ gap: 4 }}>
                <span className="muted">Secret Access Key</span>
                <input
                  className={mediaInputClass('secretAccessKey')}
                  type="password"
                  autoComplete="new-password"
                  placeholder="Chave de acesso secreta (só aparece ao criar o token)"
                  value={mediaConfig.cloudflare?.secretAccessKey || ''}
                  onChange={(e) => {
                    clearMediaField('secretAccessKey');
                    setMediaConfig((p) => ({
                      ...p,
                      cloudflare: { ...p.cloudflare, secretAccessKey: e.target.value },
                    }));
                  }}
                />
                {mediaErrors.secretAccessKey ? (
                  <span className="field-error">{mediaErrors.secretAccessKey}</span>
                ) : null}
              </label>
              <label className="stack" id="media-field-bucket" style={{ gap: 4 }}>
                <span className="muted">Bucket Name</span>
                <input
                  className={mediaInputClass('bucket')}
                  placeholder="Nome do bucket (ex.: sport)"
                  value={mediaConfig.cloudflare?.bucket || ''}
                  onChange={(e) => {
                    clearMediaField('bucket');
                    setMediaConfig((p) => ({
                      ...p,
                      cloudflare: { ...p.cloudflare, bucket: e.target.value },
                    }));
                  }}
                />
                {mediaErrors.bucket ? (
                  <span className="field-error">{mediaErrors.bucket}</span>
                ) : null}
              </label>
              <label className="stack" id="media-field-publicBaseUrl" style={{ gap: 4 }}>
                <span className="muted">Public URL / Custom Domain</span>
                <input
                  className={mediaInputClass('publicBaseUrl')}
                  placeholder="https://pub-….r2.dev ou domínio próprio"
                  value={mediaConfig.cloudflare?.publicBaseUrl || ''}
                  onChange={(e) => {
                    clearMediaField('publicBaseUrl');
                    setMediaConfig((p) => ({
                      ...p,
                      cloudflare: { ...p.cloudflare, publicBaseUrl: e.target.value },
                    }));
                  }}
                />
                {mediaErrors.publicBaseUrl ? (
                  <span className="field-error">{mediaErrors.publicBaseUrl}</span>
                ) : null}
              </label>
              <label className="stack" id="media-field-folderPath" style={{ gap: 4 }}>
                <span className="muted">Pasta / prefixo (opcional)</span>
                <input
                  className={mediaInputClass('folderPath')}
                  placeholder="Deixe em branco para salvar na raiz do bucket"
                  value={mediaConfig.cloudflare?.folderPath || ''}
                  onChange={(e) => {
                    clearMediaField('folderPath');
                    setMediaConfig((p) => ({
                      ...p,
                      cloudflare: { ...p.cloudflare, folderPath: e.target.value },
                    }));
                  }}
                />
                <span className="muted" style={{ fontSize: '0.85rem' }}>
                  Subpasta dentro do bucket (ex.: nome do cliente). Em branco = raiz do bucket.
                </span>
                {mediaErrors.folderPath ? (
                  <span className="field-error">{mediaErrors.folderPath}</span>
                ) : null}
              </label>
            </>
          ) : null}

          {mediaConfig.provider === 's3' ? (
            <>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Bucket</span>
                <input
                  className="input"
                  value={mediaConfig.s3?.bucket || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      s3: {
                        ...(p.s3 || {
                          region: 'us-east-1',
                          accessKeyId: '',
                          secretAccessKey: '',
                          bucket: '',
                        }),
                        bucket: e.target.value,
                      },
                    }))
                  }
                  required
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Região</span>
                <input
                  className="input"
                  value={mediaConfig.s3?.region || 'us-east-1'}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      s3: {
                        ...(p.s3 || {
                          bucket: '',
                          accessKeyId: '',
                          secretAccessKey: '',
                          region: 'us-east-1',
                        }),
                        region: e.target.value,
                      },
                    }))
                  }
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Access key</span>
                <input
                  className="input mono"
                  value={mediaConfig.s3?.accessKeyId || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      s3: {
                        ...(p.s3 || {
                          bucket: '',
                          region: 'us-east-1',
                          secretAccessKey: '',
                          accessKeyId: '',
                        }),
                        accessKeyId: e.target.value,
                      },
                    }))
                  }
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Secret key</span>
                <input
                  className="input mono"
                  type="password"
                  value={mediaConfig.s3?.secretAccessKey || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      s3: {
                        ...(p.s3 || {
                          bucket: '',
                          region: 'us-east-1',
                          accessKeyId: '',
                          secretAccessKey: '',
                        }),
                        secretAccessKey: e.target.value,
                      },
                    }))
                  }
                  placeholder="••••••••"
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Prefixo (opcional)</span>
                <input
                  className="input mono"
                  value={mediaConfig.s3?.prefix || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      s3: {
                        ...(p.s3 || {
                          bucket: '',
                          region: 'us-east-1',
                          accessKeyId: '',
                          secretAccessKey: '',
                        }),
                        prefix: e.target.value,
                      },
                    }))
                  }
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">URL pública base (CDN, opcional)</span>
                <input
                  className="input"
                  value={mediaConfig.s3?.publicBaseUrl || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      s3: {
                        ...(p.s3 || {
                          bucket: '',
                          region: 'us-east-1',
                          accessKeyId: '',
                          secretAccessKey: '',
                        }),
                        publicBaseUrl: e.target.value,
                      },
                    }))
                  }
                />
              </label>
            </>
          ) : null}

          {mediaConfig.provider === 'gdrive' ? (
            <>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                Crie um OAuth Client no Google Cloud (tipo Web) com redirect{' '}
                <code className="mono">…/api/media/gdrive/callback</code>. Pode colar Client
                ID/Secret aqui ou definir <code className="mono">GDRIVE_*</code> no servidor.
              </p>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Client ID (opcional se o servidor já tiver)</span>
                <input
                  className="input mono"
                  value={mediaConfig.gdrive?.clientId || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      gdrive: { ...p.gdrive, clientId: e.target.value },
                    }))
                  }
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Client Secret</span>
                <input
                  className="input mono"
                  type="password"
                  autoComplete="new-password"
                  value={mediaConfig.gdrive?.clientSecret || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      gdrive: { ...p.gdrive, clientSecret: e.target.value },
                    }))
                  }
                  placeholder="••••••••"
                />
              </label>
              <p style={{ margin: 0 }}>
                Estado:{' '}
                {mediaConfig.gdrive?.connected ? (
                  <span className="badge active">Vinculado</span>
                ) : (
                  <span className="badge offline">Não vinculado</span>
                )}
              </p>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button
                  className="btn secondary btn-sm"
                  type="button"
                  onClick={async () => {
                    try {
                      await api('/establishments/me', {
                        method: 'PATCH',
                        body: JSON.stringify({ mediaConfig }),
                      });
                      const res = await api<{ url: string }>('/media/gdrive/auth-url');
                      window.location.href = res.url;
                    } catch (err) {
                      reportError(err, 'Erro OAuth');
                    }
                  }}
                >
                  {mediaConfig.gdrive?.connected ? 'Trocar conta' : 'Ligar conta Google'}
                </button>
                {mediaConfig.gdrive?.connected ? (
                  <button
                    className="btn secondary btn-sm"
                    type="button"
                    onClick={async () => {
                      try {
                        await api('/media/gdrive/disconnect', { method: 'POST' });
                        setMediaConfig((p) => ({
                          ...p,
                          gdrive: { ...p.gdrive, connected: false },
                        }));
                        feedback.success('Google Drive desligado');
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                  >
                    Desligar
                  </button>
                ) : null}
              </div>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">ID da pasta (opcional)</span>
                <input
                  className="input mono"
                  value={mediaConfig.gdrive?.folderId || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      gdrive: { ...p.gdrive, folderId: e.target.value },
                    }))
                  }
                  placeholder="Na URL do Drive: …/folders/ESTE_ID"
                />
              </label>
              <label className="stack" style={{ gap: 4 }}>
                <span className="muted">Notas</span>
                <input
                  className="input"
                  value={mediaConfig.gdrive?.note || ''}
                  onChange={(e) =>
                    setMediaConfig((p) => ({
                      ...p,
                      gdrive: { ...p.gdrive, note: e.target.value },
                    }))
                  }
                />
              </label>
            </>
          ) : null}

          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" type="submit">
              Guardar mídia
            </button>
            <button
              className="btn secondary"
              type="button"
              disabled={testingMedia}
              onClick={() => void testMedia()}
            >
              {testingMedia ? 'A testar…' : 'Testar ligação'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
