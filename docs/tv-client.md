# Cliente TV

App estático leve em `apps/tv` (Vite, sem framework UI).

## Visual

Pareamento em duas colunas (marca + código). Display com fundo de quadra noturna, âmbar no timer/destaques e verde nos estados positivos. Fonte Outfit embutida via `@fontsource`.

## Telas

1. **Pareamento**: exibe código de 6 caracteres; entra em `pairing:join` com `{ code, secret }` (reentra após reconexão); escuta `paired`
2. **Display**: placar, vídeo opcional, faixa, 2 QR Codes, timer, indicador de conexão

Nomes e cores dos jogadores vêm do claim feito no celular (QR). Ao fim do horário, a identidade é limpa.

## Alerta de encerramento

Com sessão ativa e ≤ 10 minutos restantes, overlay central (“Faltam … para o encerramento”) durante ~9 s, uma vez por `session.id`. Depois o placar/vídeo/QRs continuam.

## QR Codes e ticker

- QR A/B ~200px (legível à distância).
- Ticker: textos separados por **dois ou mais espaços** (ou `|`) passam em rotações distintas (uma parte de cada vez).
- Reset dual: banner «aguardando Controle A/B»; pontuar (+/−) no pad **cancela** o reset pendente.

## Vídeo da quadra

A área de vídeo usa um ficheiro (`mediaUrl`) ou a playlist da quadra (`mediaPlaylist`), com rotação e YouTube. A escolha é feita em Operação → Layout da TV. Ficheiros no endpoint privado do R2/S3 são servidos por `GET /media/playback/:id` para o player conseguir começar. O `<video>` só arranca em `canplay` (sem `load()` a seguir ao `src`, que deixava o ecrã preto).

### Modo propaganda na quadra

Com `presentationMode: broadcast` (sem sessão/jogo e sem reserva nos próximos `preGameLeadMin` minutos, default 15), a TV fica em **ecrã inteiro** só com o vídeo/playlist da quadra. Quando falta pouco para a reserva ou há jogo, passa a `match` (placar, QR, faixa). O heartbeat HTTP devolve snapshot atualizado para mudar de modo sem recarregar a página.

No modo `match`, o **primeiro nome de quem reservou** aparece na topbar **ao lado do relógio** (`sessionBooking` com sessão ligada à reserva, ou `nextBooking` antes do jogo). O placar A/B mostra os jogadores dos controlos (ou «Lado A» / «Lado B»), não o nome da reserva.

Em **`broadcast`** (sem horário), o **rodapé (ticker)** usa o `tickerMessage` da **playlist** que está a passar (Cadastros → Vídeos → Playlists → Editar), se `showTicker` estiver ativo no layout da quadra. Cada linha (ou trecho separado por `|` / dois espaços) passa em rotação. Sem texto na playlist, cai na faixa configurada na quadra (Operação → Layout).

## Desvincular TV

Quando o admin **desvincula** (quadra ou TV de divulgação), a API envia `tv:unpaired` pelo WebSocket, invalida o token e a app TV apaga o token local, mostra o ecrã de pareamento e deixa de receber estado. Heartbeats HTTP com token inválido também forçam novo pareamento.

## Controlo QR (app control)

- Claim guarda `claimEpoch` no `localStorage` do token.
- Score/reset enviam `claimEpoch`; HTTP 409 → aparelho desligado.
- Lado ocupado: novo aparelho fica em «Aguardando liberação»; o ligado vê pedido Liberar/Recusar.
- QR na TV some quando o lado está `claimed` (mostra «Conectado»). Com **A e B** ligados, a faixa de QR some e ficam placar, vídeo e faixa de anúncios.
- Layout operacional: placar e vídeo **50/50**; o vídeo/playlist definidos em Operação → Conteúdo na TV.
- Endpoints: `POST .../approve-transfer`, `POST .../deny-transfer`, `POST .../disconnect`.

## Modo divulgação

URL recomendada: `https://tv-arena.pfstech.com.br/` (mesma da quadra). Pareamento igual (código 6 chars); no dashboard vincule na **quadra** ou em **Cadastros → TVs divulgação** — a app **ajusta sozinha** (URL + ecrã) conforme o vínculo; consulta a API de tempos a tempos e reage a **desvincular** (`tv:unpaired`). Tokens em `localStorage.arenasport_display_token` / `arenasport_tv_device_token`. Divulgação: `/displays/auth` + heartbeat; quadra: `/tv/auth` + snapshot:

- `kind: media|url` → `<video>` / `<img>`
- `kind: youtube` → iframe `youtube-nocookie` em ciclo (`loop` + `playlist` do mesmo vídeo), **com áudio** (`mute=0` na API de divulgação)
- Vídeo HTML5 da divulgação tenta reproduzir **com som**; se o browser bloquear autoplay com áudio, aparece «Toque para ativar o som»
- Rotação só muda de item quando a playlist tem mais do que um; o heartbeat não recarrega o vídeo
- Mensagem da TV: cada linha (quebra de linha, dois espaços ou `|`) passa na faixa, com texto maior

## Persistência

`localStorage.arenasport_tv_device_token` — TV de quadra. Reconexão usa `tv:auth` + `state:sync`.

## Compatibilidade

Build target ES2019, CSS Grid, Socket.IO com fallback polling. Vídeo da **quadra** com `playsinline muted loop`; TV **divulgação** com som quando o browser permitir.

## Variáveis

- `VITE_API_URL` (default `http://localhost:3001`)
- `VITE_WS_URL` (default = API)
