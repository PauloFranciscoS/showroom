# Domínio

## Entidades principais

- **Establishment**: estabelecimento com N quadras; `name`, `slug`, `logoUrl` (branding; ficheiros em `{destino mídia}/{slug}/logo/` e biblioteca em `…/midia/`); `apiKey` opcional
- **User**: conta de acesso ao painel (persistida no Postgres); roles `owner` | `admin` | `operator`
  - **Administrador** (`owner`/`admin`): Configuração, auditoria, usuários, regenerate API key e exclusão de TVs vinculadas
  - **Usuário** (`operator`): operação, agenda (CRUD + start/pause/transfer/no-show), avaliações (leitura), cadastros sem ações destrutivas de admin
- **AuditLog**: trilha de mutações (ator, entidade, before/after) — users, bookings, sessões, cadastros, establishment
- **mediaConfig** (no Establishment): provedor `local` | `network` | `s3` | `gdrive` | `cloudflare`; rede com `networkAuthMode` guest/credentials; gdrive com OAuth (client na UI ou `GDRIVE_*`) + `folderId`
- **emailConfig** (no Establishment): SMTP próprio; fallback `SMTP_*` no servidor
- **whatsappConfig** (no Establishment): `openwa` | `meta` | `log`; sessão OpenWA; toggles/textos de lembrete e avaliação
- **autoStartSessions** (no Establishment, default `true`): worker inicia sessão quando a quadra está livre, controlos A/B sem jogador e há reserva na janela (`startsAt` ou até `preGameLeadMin` antes)
- **preGameLeadMin** (default `15`): minutos antes de `startsAt` a TV da quadra sai do vídeo ecrã inteiro e mostra placar/QR (`presentationMode: match`)
- **sessionGraceMin** (default `5`): minutos após `endsAt` da sessão antes de encerrar e rodar novos QRs (controlos antigos deixam de funcionar)
- **presentationMode** no snapshot da TV: `broadcast` (só vídeo, sem jogo nem reserva iminente) ou `match` (layout operacional)
- **sessionBooking** / **nextBooking** no snapshot: nome de quem reservou para a TV/admin junto ao relógio; placar A/B usa nomes dos controlos ou «Lado A/B»
- **apiKey** (no Establishment): integração agenda (`X-Api-Key`)
- **Court**: quadra isolada (status idle/active/paused). A TV mostra um `mediaAsset` ou uma `playlist` (não os dois ao mesmo tempo).
- **TvDevice**: vínculo permanente da TV de **quadra** (deviceToken, connectionStatus)
- **Playlist**: lista reutilizável de items (`media` | `youtube` | `url`) com `durationSec`; `tickerMessage` opcional — rodapé na TV da quadra em `presentationMode: broadcast` enquanto essa playlist está a passar
- **defaultPlaylistId** (no Establishment): propaganda padrão — TV de quadra em `broadcast` sem vídeo/playlist própria e TVs de divulgação sem `playlistId`
- **DisplayScreen**: TV de **divulgação**; `playlistId` → Playlist (legado: JSON de IDs de mídia). Em signage, vincula-se a uma **Unidade** por `unitId`; `contentVersion`/`syncedVersion` derivam o status (ativa/offline/desincronizada) no Dashboard

### Sinalização (signage)

Ver [signage.md](./signage.md). Entidades próprias (não existem na vertical arena):
- **Unit (Unidade)**: local/filial do cliente onde ficam as TVs. `name`, `address?`, `notes?`. As TVs e os agendamentos pertencem a uma unidade. **Não é uma quadra renomeada** — `Court` segue só para arena.
- **ContentSchedule (Agendamento)**: playlist exibida numa unidade numa janela de horário/dias (`startMinute`/`endMinute`, `weekdays`, `priority`). Resolução na TV: agendamento ativo → playlist própria → padrão → legado.
- **Licença** (no Establishment): `licensePlan`, `maxUnits`, `maxDevicesPerUnit` — travam cadastro de unidades e de dispositivos por unidade.
- **Booking**: reserva de agenda (≠ CourtSession). Status `scheduled` | `checked_in` | `cancelled` | `no_show` | `completed`. Fonte `internal` | `api`. Pode ligar a uma `CourtSession` via `courtSessionId`. Overlap na mesma quadra é rejeitado. Transferência de slot só antes de iniciar (ou após encerrar) a sessão.
- **NotificationOutbox**: fila de e-mail/WhatsApp (`pending`/`sent`/`failed`/`cancelled`) com `idempotencyKey` e `scheduledFor` ajustado ao horário comercial. WhatsApp via OpenWA (número dedicado; cliente não oficial) ou Meta Cloud API / log

### WhatsApp (OpenWA)

Sidecar OpenWA na rede Docker; o admin liga a sessão com QR embutido (sem login do dashboard OpenWA). Envios: lembrete ~24h e avaliação pós-jogo. Risco de restrição de conta — usar número dedicado.
- **FeedbackRequest**: pedido de avaliação pós-horário (token público, notas ambiente/sistema)
- **ControlSlot** + **ControlToken**: slots A/B; tokens rotacionam por horário. `claimEpoch` garante **1 controlo ativo por lado** (take-over desliga o aparelho anterior)
- **GameType**: regras JSON (tennis, bitennis, volleyball, simple); cadastro pode pedir sugestão via LLM (`OPENAI_API_KEY` / `LLM_*`) ou heurística local
- **CourtSession**: horário operacional com `endsAt`; ao encerrar rotaciona QRs
- **Match**: placar da sessão (score JSON calculado no servidor)
- **DisplayLayout** / **TickerItem** / **MediaAsset**: apresentação na TV
- **ResetIntent**: confirmação dual de reset (janela 10s)
- **ScoreEvent**: auditoria + idempotência

## Controlo A/B — take-over com liberação

Posse do lado: o aparelho que assume recebe uma **chave de posse** (`claimKey`, HMAC do slot + `claimEpoch`), exigida em ponto, reset, liberar, recusar e desconectar. O `claimEpoch` sozinho (visível a quem tem o QR) não basta. Aparelhos ligados antes desta versão precisam escanear o QR de novo.


Cada lado (A/B) tem no máximo um telemóvel ativo. Se o lado já estiver ligado, um novo scan **pede liberação** ao aparelho atual (não toma o controlo na hora). O titular escolhe Liberar ou Recusar; ao liberar, o primeiro sai e o segundo recebe o `claimEpoch`. O jogador ligado pode **Desconectar** no pad para libertar o lado sem esperar o fim do horário. Na TV, o QR do lado conectado some (mostra «Conectado»); com A e B ligados, a faixa de QR inteira some.

## Pontuação

Motor em `@arenasport/shared`:

- **Tênis / Bitênis**: 0-15-30-40, vantagem, games/sets
- **Vôlei**: 25 pontos, win by 2, sets; set decisivo 15
- **Simples**: pontos até limite configurável

A TV só renderiza o estado; não calcula regras.

## Reset dual

Cada lado envia `reset`. Só zera o placar se A e B confirmarem dentro de 10 segundos. A TV mostra qual controlo falta. Qualquer ponto (+/−) **cancela** o intent pendente.

## Fim do horário

1. Sessão → `ended`
2. Match ativo → `finished`
3. Tokens A/B atuais → revogados; `claimEpoch` zera
4. Novos tokens emitidos → TV atualiza QRs
5. Controles antigos recebem HTTP 410

## Alerta de 10 minutos (TV)

Quando restam ≤ 10 minutos de sessão ativa, a TV mostra overlay central temporário (~9 s) e depois volta ao layout normal (uma vez por sessão).

## Auto-start de horário

1. Se `autoStartSessions`, reserva `scheduled`/`checked_in` sem `courtSessionId`, `endsAt > now`, quadra sem sessão ativa e **controlos A/B livres** (sem `displayName`).
2. Horário já começou (`startsAt <= now`) ou quadra livre com próxima reserva dentro de `preGameLeadMin` → `start-session`.
3. Sessão ativa ou jogador ligado ao controlo → aguarda; operador pode iniciar manualmente na Agenda.

## Notificações

1. Ao criar Booking com telefone/e-mail → enfileira lembrete `booking.reminder_24h` para `startsAt - 24h` (ajustado ao `businessHours`).
2. Worker na API processa outbox a cada ~20 s.
3. Sem `SMTP_*` / `WHATSAPP_*` → modo log (dev).
4. Ao encerrar CourtSession ligada a Booking → status `completed` + `FeedbackRequest` + notificação com link.
5. Cancelar / no-show com sessão ligada → encerra sem marcar `completed`/feedback.

## Avaliação

Link público `/feedback/:token` (admin Next). Notas 1–5 ambiente e sistema; uma submissão; expira em 7 dias.
