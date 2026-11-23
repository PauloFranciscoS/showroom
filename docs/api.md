# API

Base URL: `http://localhost:3001/api`

## Auth

- `POST /auth/login` `{ email, password }` → `{ accessToken, user }` — 5 tentativas/min por IP (+ `limit_req` no gateway) e bloqueio progressivo por e-mail (429). O papel/estabelecimento do token é revalidado no banco (cache 15 s): utilizador removido ou rebaixado perde acesso de imediato
- `GET /auth/me` (Bearer) → `{ id, email, name, role, establishment }`

## Usuários (só `owner` / `admin`)

- `GET /users` — lista do estabelecimento
- `POST /users` `{ email, name, password, role }` — `role`: `owner` | `admin` | `operator`
- `PATCH /users/:id` `{ name?, password?, role? }`
- `DELETE /users/:id` — bloqueia auto-exclusão e remoção do último `owner`

## Agenda / Bookings (JWT — admin ou operator)

- `GET /bookings?from=&to=&courtId=` — lista do estabelecimento
- `POST /bookings` `{ courtId, startsAt, endsAt, customerName, customerPhone, customerEmail?, notes?, externalId? }` — telefone obrigatório (BR); e-mail opcional
- `PATCH /bookings/:id` — editar campos / status (`checked_in`, etc.)
- `DELETE /bookings/:id` — cancela (`cancelled`); se houver sessão ligada, encerra e libera a quadra
- `POST /bookings/:id/start-session` — inicia `CourtSession` com duração da reserva e liga `courtSessionId`
- `POST /bookings/:id/pause-session` / `resume-session` — pausa/retoma a sessão ligada
- `POST /bookings/:id/no-show` — status `no_show`; encerra sessão ligada sem feedback de conclusão
- `POST /bookings/:id/transfer` `{ courtId?, startsAt, endsAt }` — muda slot (valida overlap); bloqueado se já houver sessão ligada

Auto-start: worker ~30 s inicia reservas `scheduled`/`checked_in` no intervalo atual quando `Establishment.autoStartSessions` (default `true`) e a quadra está livre.

Snapshot da quadra inclui `presentationMode` (`broadcast` | `match`) e opcionalmente `nextBooking`. Sessão activa termina até `sessionGraceMin` minutos depois de `endsAt` (default 5); ao encerrar, novos tokens de controlo invalidam os telemóveis ligados.

## Integração externa (API key)

- `POST /integrations/bookings` — header `X-Api-Key` (comparada pelo hash SHA-256 guardado em `Establishment.apiKey`; chaves antigas em texto puro são convertidas no arranque); body igual a create + `externalId` obrigatório (upsert)

## TVs de divulgação

- `GET|POST /displays` (JWT)
- `PATCH /displays/:id` `{ name?, message?, playlistId?, playlist? }` — preferir `playlistId`; `playlist` (IDs) é legado
- `DELETE /displays/:id` `{ adminPassword? }` — TV vinculada exige senha admin; `AuditLog`
- `POST /displays/:id/pair` `{ code }` / `POST /displays/:id/unpair` — unpair revoga token e notifica a TV (`tv:unpaired`)
- `POST /displays/auth` `{ deviceToken }` → estado com items resolvidos (`kind`, `url`, `embedUrl?`, `durationSec`)
- `POST /displays/heartbeat` `{ deviceToken }`

## Modalidades (game-types)

- `GET|POST /game-types` (JWT)
- `POST /game-types/suggest-rules` `{ name, notes? }` → regras + explicação (`source: ai|heuristic`)
- `POST /game-types/presets`
- `PATCH|DELETE /game-types/:id`

## Auditoria

- `GET /audit-logs?take=&entityType=` (JWT, owner/admin) — cadastros, users, bookings, sessões e estabelecimento

## Feedback

- `GET /feedback/:token` / `POST /feedback/:token` `{ environmentScore, systemScore, comment? }` (público)
- `GET /feedbacks` (JWT) — lista + médias

## Estabelecimento / Quadras

- `GET /establishments/me` — config; inclui `emailConfig` / `mediaConfig` / `whatsappConfig` redigidos, API key preview
- `PATCH /establishments/me` (owner/admin) `{ name?, logoUrl?, defaultPlaylistId?, … }` — `defaultPlaylistId: null` limpa propaganda padrão
- `POST /establishments/me/logo` (multipart `file`, owner/admin) — PNG/JPEG/WebP até **512 KB** e **512×512 px** (SVG até 256 KB); grava em `{destino}/{slug}/logo/` e define `logoUrl` como **`/api/media/files/{slug}/logo/{ficheiro}`**, onde `{ficheiro}` é o nome **no armazenamento** (token), não necessariamente o nome original do upload — servido pela API, inclusive S3/R2 privado. Respostas de `GET /establishments/me`, login e `/auth/me` normalizam URLs legadas/remotas para esse formato.
- `POST /establishments/me/rotate-api-key` (owner/admin)
- `GET /courts` — listagem leve; `GET /courts/pulse` — alertas TV + convidado em destaque (topbar); `GET /courts/:id` detalhe; `?view=live` para polling
- `POST /courts` / `PATCH|DELETE /courts/:id` — CRUD com `AuditLog`

## Playlists (JWT)

- `GET|POST /playlists` — `{ name, items?, tickerMessage? }`; listagem inclui `isDefault`
- `GET|PATCH|DELETE /playlists/:id` — `tickerMessage`: faixa do rodapé na TV (modo propaganda) para **esta** playlist (linhas ou `|`)
- `POST /playlists/:id/set-default` (owner/admin) — define propaganda padrão do estabelecimento
- Item: `{ kind: 'media'|'youtube'|'url', mediaAssetId?, url?, title?, durationSec? }`

## TV

- `POST /tv/pairing-code` → `{ code, expiresAt, secret }` — código de 6 caracteres; `secret` é exigido em `pairing:join` (só a TV que pediu o código recebe o `deviceToken`). Limite 10/min por IP
- `POST /tv/pair/:courtId` `{ code }` (admin)
- `POST /tv/unpair/:courtId` (admin) — remove vínculo, revoga token e notifica a TV
- `POST /tv/auth` `{ deviceToken }`
- `POST /tv/heartbeat` `{ deviceToken }` → `{ ok, courtId, serverTime, snapshot }`
- `GET /tv/status` (admin)

## Sessões / Partidas

- `POST /sessions/:courtId/start` `{ durationMin, gameTypeId?, sideALabel?, sideBLabel? }`
- `POST /sessions/:courtId/pause|resume|end`
- `POST /matches/:courtId/start|finish|reset`

## Controles (QR)

- `GET /controls/:token[?claim=<pendingClaimId>]` — inclui `claimed`, `displayName`, `color`, `claimEpoch`, `pendingClaim` (o `id` só para quem pediu) e `handoff` (só para o aparelho aprovado, com `claimKey`)
- `POST /controls/:token/claim` `{ name, color }` → se livre: `{ claimEpoch, claimKey, … }`; se ocupado: `{ pendingApproval: true, pendingClaimId, pendingClaim }`
- `POST /controls/:token/approve-transfer` `{ claimEpoch, claimKey }` — titular libera; segundo aparelho recebe via `handoff`
- `POST /controls/:token/disconnect` `{ claimEpoch, claimKey }` — jogador sai e libera o lado para outro scanear o QR
- `POST /controls/:token/deny-transfer` `{ claimEpoch, claimKey }` — titular recusa o pedido
- `POST /controls/:token/score` `{ action: "plus"|"minus", claimEpoch, claimKey }` + header `Idempotency-Key` — 409 se epoch ou `claimKey` (chave de posse, HMAC do slot+epoch) inválidos; **cancela** reset dual pendente
- `POST /controls/:token/reset` `{ claimEpoch, claimKey }` — mesma validação de epoch
- WS: `controls:claim-request` (pedido/negação), `controls:replaced` (após liberação)

## Layout / Mídia

- `GET|PUT /layout/:courtId`
- `GET|PUT /layout/:courtId/ticker`
- `GET /media`
- `POST /media/test-connection` (owner/admin) — testa o provider activo; 400 devolve `message` e `fields` (`accessKeyId`, `secretAccessKey`, `bucket`, `accountId`, …) para marcar o input
- `POST /media/gdrive/disconnect` (owner/admin)
- `GET /media/gdrive/auth-url` — OAuth (Client ID/Secret do `mediaConfig.gdrive` ou `GDRIVE_*`)
- `POST /media/upload` (multipart `file`) — tipo validado pelos **magic bytes** (MP4/MOV/WebM/PNG/JPEG/GIF/WebP; SVG não entra na biblioteca); grava em `{destino}/{slug-estabelecimento}/midia/` conforme `Establishment.mediaConfig` (local / network / s3 / gdrive / cloudflare)

## WhatsApp (OpenWA)

- `GET /whatsapp/status` (owner/admin)
- `POST /whatsapp/session/start` — cria/inicia sessão e devolve QR
- `POST /whatsapp/session/disconnect`
- `POST /whatsapp/test` `{ phone, text? }`

- `POST /media/from-url` `{ url }` — descarrega imagem/vídeo da internet (fallback sem OAuth no Drive). Anti-SSRF: só http/https em portas 80/443/8080/8443, sem IPs internos (validado no DNS e em cada redirect), máx. 80 MB em streaming
- `PUT /media/:id/file` (multipart) — substitui ficheiro e atualiza referências (quadras/playlists)
- `DELETE /media/:id` — delete destrutivo: só owner/admin
- `POST /media/assign/:courtId` `{ mode: "none"|"video"|"playlist", mediaAssetId?, playlistId? }` — um vídeo ou uma playlist na TV da quadra
- `GET /media/files/:filename` e `GET /media/files/:seg1/:seg2/:filename` (ex.: `{slug}/logo/{ficheiro}`) — imagens/logos públicos (sem JWT); procura local/rede, subpastas e fallback S3/R2
- `GET /media/playback/:id` — reproduz o ficheiro na TV (Range). R2/S3 usa as credenciais do estabelecimento quando o URL gravado é o endpoint privado
- `GET /media/gdrive/auth-url` (owner/admin) → `{ url }` OAuth Google Drive
- `GET /media/gdrive/callback?code=&state=` — callback OAuth; guarda `refreshToken` em `mediaConfig.gdrive` e redireciona ao admin

Env servidor: `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `GDRIVE_REDIRECT_URI`.

## WebSocket (Socket.IO)

Em produção: `wss://arena.pfstech.com.br/socket.io` (via gateway nginx no Coolify). Em local: `http://localhost:3001`.

Eventos (`@arenasport/shared` → `WsEvents`):

| Evento | Direção | Descrição |
|--------|---------|-----------|
| `pairing:join` | TV→API | `{ code, secret }` — entra na room `pairing:{code}` só com o segredo devolvido por `/tv/pairing-code` |
| `paired` | API→TV | Entrega `deviceToken` + snapshot |
| `tv:auth` | TV→API | Autentica com deviceToken (quadra) |
| `tv:register` | TV→API | Entra na room do token (divulgação ou quadra) |
| `tv:unpaired` | API→TV | Admin desvinculou — apagar token e parear de novo |
| `tv:heartbeat` | TV→API | Mantém online |
| `state:sync` | TV→API | Pede snapshot |
| `state:update` | API→TV | Snapshot completo |
| `score:changed` | API→TV | Placar |
| `session:changed` | API→TV | Sessão |
| `controls:rotated` | API→TV | Novos QRs |
| `controls:replaced` | API→TV | Lado A/B assumido por outro pad |
| `layout:changed` | API→TV | Layout |
| `reset:pending` | API→TV | Estado do reset dual |

## Segurança (Fase 4)

- **Arranque**: a API recusa subir sem `JWT_SECRET` (32+ caracteres em produção, não pode ser valor de exemplo), `CORS_ORIGIN` e `DATA_ENCRYPTION_KEY` (produção). `ADMIN_PASSWORD` é obrigatório no bootstrap (12+ em produção)
- **Segredos no banco**: campos secretos de `emailConfig`, `whatsappConfig` e `mediaConfig` gravados como `enc:v1:…` (AES-256-GCM, chave `DATA_ENCRYPTION_KEY`); valores antigos são cifrados no arranque. Sem a chave correta o campo é tratado como vazio (volte a colar a credencial)
- **Headers**: helmet (CSP `default-src 'none'`, CORP `cross-origin` para a TV), `nosniff` em todos os ficheiros servidos; SVG com CSP `sandbox`. `/media/files/*` só serve tipos de mídia conhecidos
- **WebSocket**: CORS com a mesma allowlist `CORS_ORIGIN`
- **Configuração**: `mediaConfig.localPath/networkPath` só dentro de `MEDIA_DIR`, `MEDIA_NETWORK_PATH`, `/mnt`, `/media` ou `MEDIA_ALLOWED_ROOTS`; `whatsappConfig.baseUrl` só no host de `OPENWA_BASE_URL` ou `OPENWA_ALLOWED_HOSTS`

## Sessão do painel e tempo real (Fase 7)

- `POST /auth/login` também grava o cookie `as_session` (`HttpOnly`, `SameSite=Strict`, `Secure` em produção, 8 h). Clientes de API continuam a usar `accessToken` com `Authorization: Bearer`
- Com sessão por cookie, `POST/PUT/PATCH/DELETE` exigem o cabeçalho `x-arenasport-csrf: 1`
- `POST /auth/logout` apaga o cookie e invalida todos os tokens já emitidos para o utilizador (`tokenVersion`; a troca de senha faz o mesmo)
- `COOKIE_SECURE=false` só para aceder ao painel por http (LAN); por defeito `Secure` em produção
- Produção: o socket do painel usa `/socket.io` na mesma origem (gateway nginx → API); `NEXT_PUBLIC_WS_URL` só em dev/E2E
- WebSocket `admin:join` (cookie no handshake ou `{ token }`) → sala `est:{establishmentId}`; evento `admin:court-changed { courtId, event }` sempre que uma quadra muda
- `DELETE /courts/:id` → `{ ok, archived }`: com histórico arquiva; recusa com horário em curso ou reservas futuras
