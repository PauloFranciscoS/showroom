'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { useSaveFeedback } from '@/components/SaveFeedback';
import { api } from '@/lib/api';
import { startVisibleInterval } from '@/lib/poll';
import { useCourtEvents } from '@/lib/realtime';

type GameType = { id: string; name: string };
type Court = {
  id: string;
  name: string;
  status: string;
  defaultGameTypeId?: string | null;
  tvDevice?: { connectionStatus: string; pairingCode?: string | null } | null;
  mediaAsset?: { id: string; url: string; filename: string } | null;
  playlist?: { id: string; name: string } | null;
  tickerItems?: Array<{ id: string; text: string; order: number; active: boolean }>;
  matches?: Array<{ id: string; status: string; sideALabel: string; sideBLabel: string; score: unknown }>;
  sessions?: Array<{ id: string; status: string; endsAt?: string; durationMin: number }>;
};

type LayoutConfig = {
  showVideo: boolean;
  showTicker: boolean;
  showQrCodes: boolean;
  showSessionTimer: boolean;
  scoreRatio: number;
  videoRatio: number;
  tickerHeightPx: number;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  logoUrl?: string | null;
  framePaddingPx: number;
  fontFamily: string;
};

const defaultLayout: LayoutConfig = {
  showVideo: true,
  showTicker: true,
  showQrCodes: true,
  showSessionTimer: true,
  scoreRatio: 50,
  videoRatio: 50,
  tickerHeightPx: 56,
  backgroundColor: '#10261c',
  accentColor: '#c4890a',
  textColor: '#f3efe6',
  logoUrl: null,
  framePaddingPx: 16,
  fontFamily: '"Outfit", "Segoe UI", sans-serif',
};

export default function CourtPage() {
  const params = useParams<{ id: string }>();
  const courtId = params.id;
  const [court, setCourt] = useState<Court | null>(null);
  const [gameTypes, setGameTypes] = useState<GameType[]>([]);
  const [media, setMedia] = useState<Array<{ id: string; filename: string }>>([]);
  const [playlists, setPlaylists] = useState<Array<{ id: string; name: string }>>([]);
  const [screenMode, setScreenMode] = useState<'none' | 'video' | 'playlist'>('none');
  const [layout, setLayout] = useState<LayoutConfig>(defaultLayout);
  const [tickerText, setTickerText] = useState('');
  const [pairCode, setPairCode] = useState('');
  const [durationMin, setDurationMin] = useState(60);
  const [gameTypeId, setGameTypeId] = useState('');
  const [sideA, setSideA] = useState('Lado A');
  const [sideB, setSideB] = useState('Lado B');
  const [error, setError] = useState('');
  const feedback = useSaveFeedback();

  const loadStatic = useCallback(async () => {
    const [c, gt, lay, med, pls] = await Promise.all([
      api<Court>(`/courts/${courtId}`),
      api<GameType[]>('/game-types'),
      api<LayoutConfig>(`/layout/${courtId}`),
      api<Array<{ id: string; filename: string }>>('/media'),
      api<Array<{ id: string; name: string }>>('/playlists'),
    ]);
    setCourt(c);
    setGameTypes(gt);
    setLayout({ ...defaultLayout, ...lay });
    setMedia(med);
    setPlaylists(pls);
    setScreenMode(c.playlist?.id ? 'playlist' : c.mediaAsset?.id ? 'video' : 'none');
    setGameTypeId(c.defaultGameTypeId || gt[0]?.id || '');
    setTickerText((c.tickerItems || []).map((t) => t.text).join('\n'));
  }, [courtId]);

  /** Poll leve: só estado operacional (status, sessão, TV, partida). */
  const loadLive = useCallback(async () => {
    const c = await api<Court>(`/courts/${courtId}?view=live`);
    setCourt((prev) =>
      prev
        ? {
            ...prev,
            status: c.status,
            tvDevice: c.tvDevice,
            sessions: c.sessions,
            matches: c.matches,
            defaultGameTypeId: c.defaultGameTypeId ?? prev.defaultGameTypeId,
          }
        : c,
    );
  }, [courtId]);

  const load = useCallback(async () => {
    await loadStatic();
  }, [loadStatic]);

  useEffect(() => {
    loadStatic().catch((e) => setError(e.message));
    // Tempo real via socket; o intervalo fica só como reserva.
    return startVisibleInterval(() => {
      loadLive().catch(() => undefined);
    }, 120_000);
  }, [loadStatic, loadLive]);

  useCourtEvents(() => {
    loadLive().catch(() => undefined);
  }, courtId);

  const activeSession = useMemo(
    () => court?.sessions?.find((s) => s.status === 'active' || s.status === 'paused'),
    [court],
  );

  async function run(action: () => Promise<unknown>, okMsg: string) {
    setError('');
    try {
      await action();
      feedback.success(okMsg);
      await load();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Erro';
      setError(message);
      feedback.error(message);
    }
  }

  function onPair(e: FormEvent) {
    e.preventDefault();
    return run(
      () => api(`/tv/pair/${courtId}`, { method: 'POST', body: JSON.stringify({ code: pairCode }) }),
      'TV vinculada',
    );
  }

  function onStartSession(e: FormEvent) {
    e.preventDefault();
    return run(
      () =>
        api(`/sessions/${courtId}/start`, {
          method: 'POST',
          body: JSON.stringify({
            durationMin,
            gameTypeId,
            sideALabel: sideA,
            sideBLabel: sideB,
          }),
        }),
      'Horário iniciado. Novos QR Codes na TV e partida pronta.',
    );
  }

  function saveLayout(e: FormEvent) {
    e.preventDefault();
    const payload = { ...layout, scoreRatio: 50, videoRatio: 50, showVideo: true };
    return run(
      () => api(`/layout/${courtId}`, { method: 'PUT', body: JSON.stringify(payload) }),
      'Layout enviado para a TV',
    );
  }

  function saveTicker(e: FormEvent) {
    e.preventDefault();
    const items = tickerText
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text, order) => ({ text, order, active: true }));
    return run(
      () => api(`/layout/${courtId}/ticker`, { method: 'PUT', body: JSON.stringify({ items }) }),
      'Faixa atualizada',
    );
  }

  if (!court) {
    return (
      <AppShell subtitle="Quadra">
        <p className="muted">{error || 'Carregando…'}</p>
      </AppShell>
    );
  }

  return (
    <AppShell subtitle={court.name}>
      {error ? <p className="error">{error}</p> : null}

      <p className="page-lead" style={{ marginTop: -4 }}>
        Vínculo da TV, horário da quadra, layout e faixa de informações.
      </p>

      <div className="grid cols-2">
        <div className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>TV</h2>
          <div className="row">
            <span className={`badge ${court.status}`}>
              {court.status === 'active' ? 'em jogo' : court.status === 'paused' ? 'pausada' : 'livre'}
            </span>
            {court.tvDevice ? (
              <span
                className={`badge ${court.tvDevice.connectionStatus === 'online' ? 'active' : 'offline'}`}
              >
                {court.tvDevice.connectionStatus === 'online' ? 'TV online' : 'TV offline'}
              </span>
            ) : (
              <span className="badge offline">TV não vinculada</span>
            )}
          </div>
          <form className="row" onSubmit={onPair}>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="Código da TV"
              value={pairCode}
              onChange={(e) => setPairCode(e.target.value.toUpperCase())}
              required
            />
            <button className="btn" type="submit">
              Vincular
            </button>
          </form>
          {court.tvDevice ? (
            <button
              className="btn danger"
              type="button"
              onClick={() =>
                run(() => api(`/tv/unpair/${courtId}`, { method: 'POST' }), 'TV desvinculada')
              }
            >
              Desvincular TV
            </button>
          ) : null}
          <p className="muted" style={{ margin: 0 }}>
            Na Smart TV, abra a página da TV. Ela mostra um código. Cole esse código aqui.
          </p>
        </div>

        <div className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Horário</h2>
          {activeSession ? (
            <>
              <p style={{ margin: 0 }}>
                Status: <strong>{activeSession.status === 'active' ? 'ativo' : 'pausado'}</strong>
                {activeSession.endsAt
                  ? `. Termina às ${new Date(activeSession.endsAt).toLocaleTimeString()}`
                  : null}
              </p>
              <div className="row">
                {activeSession.status === 'active' ? (
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() =>
                      run(() => api(`/sessions/${courtId}/pause`, { method: 'POST' }), 'Pausado')
                    }
                  >
                    Pausar
                  </button>
                ) : (
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() =>
                      run(() => api(`/sessions/${courtId}/resume`, { method: 'POST' }), 'Retomado')
                    }
                  >
                    Retomar
                  </button>
                )}
                <button
                  className="btn danger"
                  type="button"
                  onClick={() =>
                    run(
                      () => api(`/sessions/${courtId}/end`, { method: 'POST' }),
                      'Horário encerrado. QR Codes renovados para o próximo grupo.',
                    )
                  }
                >
                  Encerrar horário
                </button>
              </div>
            </>
          ) : (
            <form className="stack" onSubmit={onStartSession}>
              <div>
                <label className="label">Duração (minutos)</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={480}
                  value={durationMin}
                  onChange={(e) => setDurationMin(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="label">Tipo de jogo</label>
                <select
                  className="select"
                  value={gameTypeId}
                  onChange={(e) => setGameTypeId(e.target.value)}
                >
                  {gameTypes.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid cols-2">
                <div>
                  <label className="label">Lado A</label>
                  <input className="input" value={sideA} onChange={(e) => setSideA(e.target.value)} />
                </div>
                <div>
                  <label className="label">Lado B</label>
                  <input className="input" value={sideB} onChange={(e) => setSideB(e.target.value)} />
                </div>
              </div>
              <button className="btn" type="submit">
                Iniciar horário
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Layout da TV</h2>
          <form className="stack" onSubmit={saveLayout}>
            <div className="row">
              <label>
                <input
                  type="checkbox"
                  checked={layout.showVideo}
                  onChange={(e) => setLayout({ ...layout, showVideo: e.target.checked })}
                />{' '}
                Vídeo
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={layout.showTicker}
                  onChange={(e) => setLayout({ ...layout, showTicker: e.target.checked })}
                />{' '}
                Faixa
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={layout.showQrCodes}
                  onChange={(e) => setLayout({ ...layout, showQrCodes: e.target.checked })}
                />{' '}
                QR Codes
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={layout.showSessionTimer}
                  onChange={(e) => setLayout({ ...layout, showSessionTimer: e.target.checked })}
                />{' '}
                Timer
              </label>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
              Placar e vídeo ficam 50/50. O vídeo ou a playlist escolhidos abaixo aparecem ao lado do placar.
            </p>
            <div className="grid cols-2">
              <div>
                <label className="label">Cor fundo</label>
                <input
                  className="input"
                  type="color"
                  value={layout.backgroundColor}
                  onChange={(e) => setLayout({ ...layout, backgroundColor: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Cor destaque</label>
                <input
                  className="input"
                  type="color"
                  value={layout.accentColor}
                  onChange={(e) => setLayout({ ...layout, accentColor: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="label">Conteúdo na TV</label>
              <select
                className="select"
                value={screenMode}
                onChange={(e) => {
                  const mode = e.target.value as 'none' | 'video' | 'playlist';
                  setScreenMode(mode);
                  if (mode === 'none') {
                    run(
                      () =>
                        api(`/media/assign/${courtId}`, {
                          method: 'POST',
                          body: JSON.stringify({ mode: 'none' }),
                        }),
                      'Conteúdo removido da TV',
                    );
                  }
                }}
              >
                <option value="none">Nenhum</option>
                <option value="video">Um vídeo enviado</option>
                <option value="playlist">Playlist</option>
              </select>
            </div>
            {screenMode === 'video' ? (
              <div>
                <label className="label">Vídeo</label>
                <select
                  className="select"
                  value={court.mediaAsset?.id || ''}
                  onChange={(e) =>
                    run(
                      () =>
                        api(`/media/assign/${courtId}`, {
                          method: 'POST',
                          body: JSON.stringify({
                            mode: 'video',
                            mediaAssetId: e.target.value || null,
                          }),
                        }),
                      'Vídeo associado à TV',
                    ).then(() => loadStatic())
                  }
                >
                  <option value="">Escolha um vídeo</option>
                  {media.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.filename}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {screenMode === 'playlist' ? (
              <div>
                <label className="label">Playlist</label>
                <select
                  className="select"
                  value={court.playlist?.id || ''}
                  onChange={(e) =>
                    run(
                      () =>
                        api(`/media/assign/${courtId}`, {
                          method: 'POST',
                          body: JSON.stringify({
                            mode: 'playlist',
                            playlistId: e.target.value || null,
                          }),
                        }),
                      'Playlist associada à TV',
                    ).then(() => loadStatic())
                  }
                >
                  <option value="">Escolha uma playlist</option>
                  {playlists.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <button className="btn" type="submit">
              Publicar layout
            </button>
          </form>
          <div
            className="preview"
            style={{
              background: layout.backgroundColor,
              color: layout.textColor,
              border: `2px solid ${layout.accentColor}`,
            }}
          >
            <strong>Preview</strong>
            <div style={{ marginTop: 12, opacity: 0.9 }}>
              Placar 50%, vídeo 50% (conteúdo escolhido abaixo)
            </div>
          </div>
        </div>

        <div className="card stack">
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Faixa de informações</h2>
          <form className="stack" onSubmit={saveTicker}>
            <textarea
              className="textarea"
              rows={8}
              value={tickerText}
              onChange={(e) => setTickerText(e.target.value)}
              placeholder={'Uma mensagem por linha\nOu na mesma linha: parte um  parte dois (dois espaços)'}
            />
            <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
              Na TV, cada linha é um item. Dentro da linha, <strong>dois espaços</strong> (ou{' '}
              <code className="mono">|</code>) separam partes que passam em rotações diferentes.
            </p>
            <button className="btn" type="submit">
              Atualizar faixa
            </button>
          </form>
          <div className="row">
            <button
              className="btn secondary"
              type="button"
              onClick={() =>
                run(
                  () =>
                    api(`/matches/${courtId}/start`, {
                      method: 'POST',
                      body: JSON.stringify({ gameTypeId, sideALabel: sideA, sideBLabel: sideB }),
                    }),
                  'Partida iniciada',
                )
              }
            >
              Iniciar partida avulsa
            </button>
            <button
              className="btn secondary"
              type="button"
              onClick={() =>
                run(() => api(`/matches/${courtId}/reset`, { method: 'POST' }), 'Placar resetado')
              }
            >
              Reset placar (admin)
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
