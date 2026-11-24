# Changelog

## 2026-11-24 — Agendamento por data, fuso em lista, Cloudflare e chave de licença

**Deploy:** migração `20261124170000_signage_schedule_dates_license_key` (aditiva). Build args inalterados.

- **Agendamento — datas de campanha**: `ContentSchedule` ganha `startsOn`/`endsOn` (data de entrada/saída). Permite programar campanhas que só entram no ar numa **data futura**. Resolução na TV passa a respeitar a janela de datas (no fuso do estabelecimento).
- **Configurações — fuso horário**: campo de texto vira **`<select>`** com os principais fusos do Brasil (IANA): Brasília, Bahia, Fortaleza, Manaus, Cuiabá, Rio Branco, Fernando de Noronha, etc.
- **Mídia — Cloudflare R2**: pasta/prefixo passa a ser **opcional** (em branco = raiz do bucket) e os rótulos seguem os nomes oficiais da Cloudflare (**Account ID, Access Key ID, Secret Access Key, Bucket Name, Public URL / Custom Domain**).
- **Licença — chave e bloqueio**: aba **Licença** nas Configurações para ativar uma **chave assinada** (plano, limites, validade). `Establishment` ganha `licenseKey/licenseStatus/licenseExpiresAt/licensedTo`. Estados: *Ativa / Avaliação / Bloqueada (pagamento) / Expirada / Inválida*. Quando não está ativa, o backend bloqueia novos cadastros (403) e a TV fica **sem conteúdo** (`licenseBlocked`). `POST /license/activate`, `PATCH /license` (owner). Chaves de teste: `apps/api/scripts/make-license-key.js`.
- **Projeto paralelo de licenciamento**: PRD + arquitetura + contrato de integração em [licenciamento.md](./licenciamento.md).

## 2026-11-24 — Signage orientado a mídia indoor (Unidades, agendamento, status, licença)

**Deploy:** migração `20261124120000_signage_units_schedules_license` (aditiva). Build args do admin/tv
inalterados. Em signage, o boot passa a criar também uma **Unidade** padrão e a vincular a **TV da Loja**.

- **Unidades (`Unit`)**: novo cadastro (local/filial) em Cadastros → Unidades; as TVs vinculam-se por `unitId`. Não é a quadra renomeada — `Court` segue só para a vertical arena.
- **Dashboard (signage)**: cards de status das TVs — **Ativas**, **Offline**, **Desincronizadas** — derivados do heartbeat (≤ 90 s) e da versão de conteúdo (`contentVersion`/`syncedVersion`). `GET /displays/status`.
- **Agendamento de conteúdo (`ContentSchedule`)**: programa playlist por **unidade**, janela de horário e dias da semana, com prioridade. Resolução na TV: agendamento ativo → playlist própria → playlist padrão → legado.
- **Licença/plano**: `Establishment.licensePlan/maxUnits/maxDevicesPerUnit` (Standard: 2 unidades, 5 dispositivos/unidade). Travas no backend (403) ao exceder, com aviso na UI. `GET /license`, `PATCH /license` (owner).
- **Logo → Dashboard**: emblema/logo no menu e no cabeçalho leva ao Dashboard em ambas as verticais.
- API: módulos `units`, `schedules`, `license`; `displays` aceita `unitId` e resolve conteúdo por agendamento. Doc: [signage.md](./signage.md).

## 2026-11-18 — Validação de deploy (Coolify)

- Simulação do upgrade `main` → Fase 7 com o compose de produção: tudo healthy, migrações e migração de segredos OK ([deploy-checklist.md](./deploy-checklist.md))
- Corrigido: build do admin no Docker (`socket.io-client` aninhado) e build da API sem memória (`@googleapis/drive` em vez de `googleapis`, `tsconfig.build.json`, `NODE_OPTIONS`)

## 2026-11-18 — Fase 7: refatoração, sessão em cookie e painel em tempo real

**Deploy:** migração `20261118200000_court_archive`. Utilizadores do painel precisam de entrar de novo (o token antigo em `localStorage` deixa de ser usado).

- Sessão do painel em cookie `HttpOnly`/`SameSite=Strict` + cabeçalho anti-CSRF; `POST /auth/logout`; CSP no painel
- Painel em tempo real (sala `est:{id}`), polling só de reserva
- Quadras/modalidades com histórico são arquivadas em vez de apagadas; FK protege reservas, sessões e partidas
- Proxy do admin endurecido; IA e importar de URL só para administradores
- Validação de configurações, horário comercial, fuso, datas e paginação
- Refatoração: página de Configuração por abas, armazenamento de mídia por provedor, cliente da TV em módulos
- Testes: +6 unitários, +2 integração, +2 E2E (cookie, tempo real, logout)
- Revisão ECC: socket do painel sai da sala no logout/troca de conta e expira com o token, `Origin` verificada; logout e troca de senha invalidam tokens já emitidos (`User.tokenVersion` + cache limpo — o E2E apanhou o cache de 15 s); quadra/modalidade arquivada inacessível por id e modalidade arquivada pode ser recriada; cookie malformado não dá 500; `COOKIE_SECURE`; exclusão de quadra em corrida passa a arquivar; `..` recusado nos caminhos de mídia. Migração `20261118210000_user_token_version`

## 2026-11-18 — Fase 6: operação e observabilidade

**Deploy:** configurar as variáveis `BACKUP_*` nos resources `arenasport-db` e `arenasport-app` ([operacao.md](./operacao.md)); sem elas os serviços de backup ficam unhealthy e avisam, sem afetar o resto. Opcional: `SENTRY_DSN`.

- Backup cifrado (GPG AES-256) do Postgres (6 h) e dos uploads (24 h) para S3/R2, retenção 14 dias, script de restauro; procedimento testado
- Logs JSON (pino) com `X-Request-Id`, sem tokens/senhas/query strings; Sentry opcional sem PII
- Healthchecks em todos os serviços do compose; `/__health` nos nginx
- Worker de retenção (outbox, auditoria, eventos de pontuação, tokens, pareamentos); auditoria sem segredos
- `RUN_MIGRATIONS`; OpenWA fixo em `0.30.3`
- ADR 0001 (uma réplica); runbook `docs/operacao.md`
- E2E Playwright (3 fluxos) local e no CI
- Revisão ECC: backup com falha nunca marca ok nem apaga cópias (mín. 3), sem texto claro em falha; restauro exige banco explícito e protege o banco em uso; retenção em lotes + índices `createdAt`; Sentry só registado com DSN; E2E recusa apagar bancos fora de `arena_e2e*` local

## 2026-11-18 — Fase 5: integridade, concorrência, testes e CI

**Deploy:** a migração `20261118120000_integrity_constraints` corre sozinha no arranque. Se o log mostrar `WARNING … não criado`, há dados antigos em conflito (reservas sobrepostas ou duas sessões ativas na mesma quadra) — corrigir e reaplicar.

- Placar: lock da partida + `ScoreEvent` antes do placar — sem pontos perdidos em cliques simultâneos e retry idempotente sem 500
- Reservas: advisory lock por quadra + constraint `booking_no_overlap`; sessão: lock + índice único parcial
- Controlos: take-over/desconectar/recusar atómicos por `claimEpoch`; ponto de aparelho substituído recusado dentro da transação
- Outbox: claim `FOR UPDATE SKIP LOCKED` (`processing`/`lockedAt`/`claimId`) + reaper; mensagem cancelada durante o envio não é marcada `sent`
- Workers com lease na tabela `WorkerLease` (sem prender conexão do pool); SQL com `NOW() AT TIME ZONE 'UTC'`
- `IntegrityCheckService` + `integrity.missing` no `/api/health`
- Erros antes engolidos passam a ser registados; `bootstrap()` com `.catch`
- Índices novos (auditoria, tokens, partidas, outbox pendente, reservas ativas)
- CI no GitHub Actions (typecheck, lint, unitários, integração com Postgres 16, build, audit crítico); ESLint na API
- 11 testes de integração de concorrência (`npm run test:int -w @arenasport/api`), validados com o Postgres em `America/Sao_Paulo`

## 2026-11-18 — Fase 4: segurança

**Ação obrigatória no deploy (Coolify, resource app):** definir `DATA_ENCRYPTION_KEY` (32+ caracteres, guardar cópia fora do servidor), `ADMIN_PASSWORD` forte (12+; a senha de exemplo antiga é recusada), `JWT_SECRET` novo com 32+ caracteres e `CORS_ORIGIN`. Sem isso a API não sobe. Controlos ligados antes do deploy precisam de novo scan do QR; TVs já vinculadas não são afetadas.

- Arranque falha sem segredos válidos (`src/config/env.ts`); removidos `dev-jwt-secret` e a senha padrão do admin de compose/README/seed
- Login: 5 tentativas/min por IP, bloqueio progressivo por e-mail, tempo constante; token revalidado no banco (revogação em ≤ 15 s); refresh token não usado removido
- Upload: tipo por magic bytes, extensão segura, SVG de logo sem conteúdo ativo; `nosniff` + CSP `sandbox` ao servir; `/media/files` só serve mídia
- Anti-SSRF (`safeFetch`) no importar de URL (IP validado no DNS e em redirects, limite em streaming); `whatsappConfig.baseUrl` e pastas de armazenamento restritos a allowlists
- Pareamento da TV: código de 6 caracteres + segredo exigido em `pairing:join`; throttle em `/tv/pairing-code` e `/tv/auth`
- Controlos A/B: chave de posse (`claimKey`) obrigatória; `pendingClaim.id`/`handoff` só para o aparelho certo; XSS do nome da quadra corrigido
- Segredos de SMTP/OpenWA/S3/R2/Drive cifrados (AES-256-GCM) e `apiKey` de integração guardada como hash, com migração automática no arranque
- helmet na API, CORS do WebSocket com allowlist, headers e `limit_req` no gateway, IP real via `CF-Connecting-IP`
- Dependências: `multer` 2.x, `next` 15.5.29, `npm audit fix`
- 24 testes novos (`apps/api/src/security.test.ts`)

## 2026-10-10 — TV: redirecionamento automático quadra / divulgação

- Mesma URL da TV; após vincular/desvincular no dashboard, a app escolhe quadra ou divulgação (`?mode=display`)
- Reconciliação com `/displays/auth` e `/tv/auth`; vigilância periódica se o vínculo mudar
- Docs atualizadas: tv-client, admin (displays), changelog

## 2026-10-10 — Desvincular TV (quadra e divulgação)

- `POST /tv/unpair/:courtId` e `POST /displays/:id/unpair` revogam o token ativo (`tv:unpaired` + desliga socket)
- Cliente TV: limpa token, volta ao pareamento; heartbeats 404 também revogam
- Eventos WS: `tv:register`, `tv:unpaired`
- Docs atualizadas: tv-client, changelog

## 2026-10-10 — Faixa informativa por playlist

- `Playlist.tickerMessage` (migração `20261010223000_playlist_ticker_message`); copia texto da propaganda padrão a partir de `Establishment.broadcastTickerMessage` quando existia
- TV em `broadcast` usa a faixa da playlist em exibição (não mais uma mensagem global do estabelecimento)
- Admin: campo na criação/edição de playlist; removido painel global «Faixa informativa»
- Docs atualizadas: admin, api, domain, database, tv-client, changelog

## 2026-10-10 — Admin: feedback ao guardar (toast) + playlists

- Toast global (`SaveFeedback` / `useSaveFeedback`) no AppShell; sucesso e erro visíveis ao guardar
- Playlists: **Guardar** / **Criar** voltam à lista; botões com estado a guardar
- Vídeos, Configuração, detalhe da quadra e TVs divulgação passam a usar o toast
- Docs atualizadas: admin, changelog

## 2026-10-10 — Logo com Cloudflare R2 (correção)

- `POST /establishments/me/logo` passa a gravar `logoUrl` com o **nome real no bucket** (token), não o nome original do ficheiro — corrige 500/404 com provider Cloudflare
- Erros `NoSuchKey` no R2/S3 devolvem 404 em vez de 500 em `GET /api/media/files/…`
- `GET /establishments/me` normaliza `logoUrl` como `/auth/me`
- Docs atualizadas: api, changelog

## 2026-10-10 — Faixa informativa (TV sem horário) + admin Playlists

- `Establishment.broadcastTickerMessage`; painel em Cadastros → Vídeos → Playlists; rodapé na TV em modo propaganda
- Migração `20261010210000_broadcast_ticker_message`
- Docs atualizadas: admin, api, domain, tv-client, database, changelog

## 2026-10-10 — Reserva: nome junto ao relógio (não no placar)

- Iniciar horário da agenda deixa de copiar `customerName` para o Lado A; TV mostra quem reservou ao lado do timer (`sessionBooking` / `nextBooking`)
- Topbar admin: reserva agrupada com o relógio (`hora · nome · quadra`)
- Docs atualizadas: admin, tv-client, domain, changelog

## 2026-10-10 — Propaganda padrão (playlist)

- `Establishment.defaultPlaylistId`; `POST /playlists/:id/set-default`; botão **Usar como padrão** em Cadastros → Vídeos → Playlists
- Fallback na TV de quadra (broadcast) e TVs de divulgação sem playlist própria
- Migração `20261010200000_default_playlist`
- Docs atualizadas: domain, admin, api, database, changelog

## 2026-10-10 — Logo: servir via API e URLs normalizadas

- `POST /establishments/me/logo` grava sempre `logoUrl` em `/api/media/files/{slug}/logo/…` (incl. S3/R2); leitura normaliza URLs legadas/remotas
- Servir ficheiros: busca em subpastas, fallback S3/R2 e proxy admin com headers de imagem
- Docs atualizadas: api, changelog

## 2026-10-10 — Admin: visual dashboard (shell)

- Sidebar com gradiente e ícones SVG; topbar sticky com toggle de ícone (substitui «Ocultar menu»); chip de utilizador e abas segmentadas em Configuração
- Docs atualizadas: admin, changelog

## 2026-10-10 — TV divulgação: áudio ativo

- Playlist de divulgação: vídeo e YouTube com som (`mute=0`); fallback «Toque para ativar o som» se o browser bloquear
- Docs atualizadas: tv-client, changelog

## 2026-10-10 — Admin: sidebar, alertas e auto-start com controlos livres

- Sidebar: ocultar no desktop (preferência guardada); drawer no telemóvel
- Topbar: utilizador, sino de alertas (`GET /courts/pulse`), primeiro nome de quem reservou
- Auto-start: só com quadra livre e controlos A/B sem jogador; próximo horário na antecedência da TV
- Docs atualizadas: api, admin, changelog

## 2026-10-10 — Logo: limites, aviso no admin e correção do preview

- Logo: máx. 512 KB e 512×512 px (SVG 256 KB); texto em Configuração → Ambiente
- Servir `/api/media/files/{slug}/logo/…` com rotas explícitas e `Content-Type` correto
- Docs atualizadas: api, changelog

## 2026-10-10 — Armazenamento por empresa: `{slug}/logo` e `{slug}/midia`

- Upload de logo e biblioteca de vídeos usam `{destino mídia}/{slug do estabelecimento}/logo/` ou `…/midia/`
- Logo não entra na listagem de vídeos; ficheiros locais servidos em `/api/media/files/{slug}/…`
- Docs atualizadas: api, admin, domain, changelog

## 2026-10-10 — Cadastros: Vídeos unifica biblioteca e playlists

- Menu **Vídeos** com abas Biblioteca e Playlists; URL antiga `/cadastros/playlists` redireciona
- Playlists: lista inicial, «Nova playlist» no topo; editar/criar na mesma página; guardar mantém o editor aberto
- Docs atualizadas: admin, changelog

## 2026-10-10 — Controlo desconectar, TV 50/50 e QR some com A+B

- Botão **Desconectar** no controlo libera o lado para o próximo QR
- TV em jogo: placar e vídeo 50/50; vídeo/playlist da quadra; QR some quando A e B estão ligados
- Docs atualizadas: api, tv-client, changelog

## 2026-10-10 — TV da quadra: propaganda ecrã inteiro e pré-jogo

- Sem jogo/reserva iminente: `presentationMode broadcast` (vídeo ecrã inteiro)
- `preGameLeadMin` (default 15) antes da reserva volta ao layout com placar e QR
- `sessionGraceMin` (default 5) após `endsAt` encerra sessão e desliga controlos
- Migração `20261010180000_session_timing_prefs`
- Docs atualizadas: domain, tv-client, api, database, admin, changelog

## 2026-10-08 — Layout do painel

- Menu com faixa âmbar no item ativo, botões com área de toque maior e foco visível
- Atalho «Ir para o conteúdo»
- Docs atualizadas: admin, changelog

## 2026-10-08 — Telas com texto mais direto

- Painel, TV e controle: frases de quem opera a arena, fundo liso e cartões mais simples
- Docs atualizadas: admin, changelog

## 2026-10-08 — TV da quadra: vídeo deixa de ficar preto

- O player arranca quando o ficheiro está pronto, em vez de cancelar a reprodução no carregamento
- Vídeo no R2/S3 com URL privada passa por `GET /media/playback/:id`
- Docs atualizadas: api, tv-client, changelog

## 2026-10-08 — TV divulgação: YouTube estável e faixa por linhas

- O embed YouTube fica em ciclo e o heartbeat deixa de recarregar o vídeo
- Mensagem da TV de divulgação: cada quebra de linha passa na barra, com texto maior
- Docs atualizadas: tv-client, admin, changelog

## 2026-10-08 — Operação: vídeo ou playlist na TV da quadra

- Layout da TV associa um vídeo enviado ou uma playlist (com YouTube)
- A TV roda a playlist na área de vídeo
- Migração `20261008120000_court_playlist`
- Docs: admin, api, domain, database, tv-client, changelog

## 2026-10-08 — Playlist: vídeo enviado e YouTube na criação

- Teste R2 diz quando o armazenamento está ativo; avisa se a URL pública for o endpoint privado
- Nova playlist aceita vídeos da biblioteca e links YouTube no mesmo formulário
- Docs: admin, changelog

## 2026-10-08 — Mídia: campo com erro marcado no formulário

- Teste de ligação devolve `fields` e o admin pinta o input a vermelho com a mensagem por baixo
- Docs: api, changelog

## 2026-10-08 — Mídia: teste indica o campo com erro

- `POST /media/test-connection` valida Account ID, Bucket, Access Key ID e Secret antes de falar com o R2/S3
- Endereço no lugar da chave (`.r2.cloudflarestorage.com`) gera mensagem a apontar o campo
- Docs: api, changelog

## 2026-10-07 — Fase 3 (in_progress): Config abas, mídia, OpenWA

- Configuração: Ambiente · Mídia · E-mail · Integrações · WhatsApp · Auditoria
- Drive: Client ID/Secret na UI ou env; ligar/trocar/desligar; pasta; `POST /media/test-connection`
- Rede: guest vs utilizador; teste de path montado
- WhatsApp: `whatsappConfig` + sidecar OpenWA + QR no admin; adapter outbox (lembrete + avaliação)
- Migração `20261007180000_whatsapp_config`; compose `openwa`
- Docs: roadmap Fase 3, admin, api, domain, database, architecture, melhorias, todo
- Planeamento apenas: calendário externo, CRM, PIX

## 2026-10-07 — Controlo: liberação antes do take-over + QR some na TV

- Novo scan com lado ocupado pede liberação ao aparelho ligado (Liberar/Recusar)
- QR do lado conectado deixa de aparecer na TV («Conectado»)
- Mantém: +/− cancela reset dual pendente
- Migração `20261007160000_control_pending_claim`
- Docs: domain, tv-client, api, database, changelog

## 2026-10-07 — TV: QR maior, ticker por partes, reset cancelável

- QR codes ~200px na TV de quadra
- Ticker: espaços duplos (ou `|`) separam partes em rotações sucessivas
- Banner de reset indica qual controlo falta; +/− no pad cancela reset pendente (API + TV)
- Docs: tv-client, changelog

## 2026-10-07 — Dashboard: sidebar, branding, Cloudflare, playlists

- Sidebar: scroll do menu + removido atalho «+ Novo usuário»
- Branding: nome da empresa + logo (`logoUrl`, `POST /establishments/me/logo`); favicon e topbar/sidebar
- Mídia: provider `cloudflare` (URL pública + pasta; upload R2 opcional)
- Playlists: CRUD (`/playlists`) com mídia, URL e YouTube/live; TVs escolhem `playlistId`
- TV lobby: iframe YouTube + rotação por `durationSec`
- Migração `20261007150000_brand_playlists_cloudflare`
- Docs atualizadas: admin, api, domain, database, tv-client, melhorias, changelog

## 2026-10-07 — Performance: admin + API

- Admin: cache/`fetchMe` deduplicado; polling Operação/quadra 20s só com aba visível
- Dashboard deixa de pedir `/establishments/me`; Agenda sem double-fetch; auditoria lazy
- Proxy Next faz stream da resposta; `GET /courts` mais leve; `?view=live` no detalhe
- `GET /establishments/me` sem nested courts; índice `CourtSession(status, endsAt)`; worker sessões ~12s
- Docs atualizadas: api, admin, database, melhorias, changelog

## 2026-10-07 — Fase 2.1: auto-start, RBAC, GDrive OAuth, auditoria

- Auto-start de horário (`Establishment.autoStartSessions`, default ligado; worker ~30 s); Configuração → Ambiente
- Agenda: pausar/retomar, não compareceu, cancelar com liberação de sessão, transferir slot (`POST /bookings/:id/transfer`)
- RBAC: deletes destrutivos e Configuração/Usuários só `owner`/`admin`; operator mantém operação e agenda
- Google Drive: OAuth (`GDRIVE_*`), callback, upload multipart; import URL como fallback
- Auditoria: users, bookings, CourtSession; `GET /audit-logs?entityType=`; filtro na UI
- Migração `20261007120000_auto_start_sessions`
- Docs atualizadas: api, admin, domain, database, roadmap (Fase 2.1 `done`), melhorias, changelog, `.env.example`

## 2026-10-07 — Docs: levantamento em melhorias.md

- Novo [docs/melhorias.md](./melhorias.md): concluído vs pendente + tabela/notas para achados de teste
- Índice em [docs/README.md](./README.md) aponta para o ficheiro

## 2026-10-07 — Agenda: telefone obrigatório formatado (DD)

- Reserva: telefone obrigatório; e-mail continua opcional
- Máscara/visualização `(11) 98765-4321`; API normaliza com DDI 55
- Docs atualizadas: api, changelog

## 2026-10-07 — Agenda: fim ≥ início + dias seguintes

- Formulário: horário de fim não pode ser anterior ao início (`min` + ajuste automático)
- Lista: reservas do dia selecionado e secção dos próximos 7 dias
- Docs atualizadas: admin, changelog

## 2026-10-07 — Configuração: SMTP detalhado + API key explicada

- `Establishment.emailConfig` (SMTP por estabelecimento); envios usam config do tenant ou `SMTP_*`
- Admin Configuração → Ambiente: formulário SMTP (host, porta, TLS, user, senha, from, reply-to)
- API key: painel com propósito, endpoint, header `X-Api-Key`; gerar/regenerar (`POST /establishments/me/rotate-api-key`) com cópia única
- Migração `20261007020000_email_config`
- Docs atualizadas: admin, api, domain, database, changelog

## 2026-10-07 — Atalho usuário só na sidebar; label Usuário

- Removido «Novo utilizador» da topbar; mantido só `+ Novo usuário` na barra lateral
- Labels UI: Utilizador(es) → Usuário(s); perfil `operator` → Usuário
- Docs atualizadas: admin, changelog

## 2026-10-07 — CRUD cadastros, IA modalidades, mídia/storage, auditoria

- Quadras e modalidades: editar/excluir no admin; `AuditLog` nas mutações
- Modalidades: `POST /game-types/suggest-rules` (LLM opcional + fallback heurístico)
- Mídia: upload, `from-url`, `PUT :id/file` (update), delete; `Establishment.mediaConfig` (local/rede/S3/gdrive)
- Configuração (`/settings`): abas Ambiente, Mídia, Auditoria; menu **Administração** → **Configuração**
- Utilizadores passam para Cadastros; labels Administrador / Operador
- TVs divulgação: editar nome; excluir vinculada exige senha de administrador + audit
- Migração `20261007010000_audit_media_config`
- Docs atualizadas: admin, api, domain, database, changelog

## 2026-10-06 — Fase 2: TVs divulgação, notificações e avaliações

- `DisplayScreen`: TVs sem quadra (playlist/propaganda); admin `/cadastros/displays`; TV `?mode=display`
- Motor `NotificationOutbox` + worker; adapters e-mail SMTP e WhatsApp Cloud API (dev: log)
- Lembrete 24h antes da reserva respeitando `businessHours` / timezone do estabelecimento
- Avaliação pós-horário (`FeedbackRequest`) + página pública `/feedback/:token` + lista `/avaliacoes`
- Admin: Horário e alertas (`/settings`); docs e roadmap Fase 2 `done`
- Migração `20261006220000_phase2_hub`
- Docs atualizadas: domain, api, admin, database, tv-client, changelog, roadmap, `.env.example`

## 2026-10-06 — Fase 1: Cadastros, Agenda, controlos e alerta TV

- Admin: menu Principal (Operação, Agenda) + Cadastros (hub, quadras, tipos de jogo, mídia); Operação sem form de criar quadra; redirects `/game-types` e `/media`
- API: módulo `Booking` (`/bookings`, `start-session`) + `POST /integrations/bookings` (`X-Api-Key` / `Establishment.apiKey`)
- Controlos: `claimEpoch` — take-over A/B (máx. 1 pad por lado); 409 no pad antigo; evento `controls:replaced`
- TV: overlay aos 10 minutos do fim do horário (~9 s)
- Migração `20261006190000_bookings_claim_epoch`
- Docs: domain, api, admin, database, tv-client, roadmap (Fase 1 `done`), changelog

## 2026-10-06 — Roadmap ERP (Fase 0)

- `docs/roadmap.md`: acompanhamento por fases (`planned` / `in_progress` / `done` / `deferred`)
- `tasks/todo.md`: checklist operacional da Fase 1 e 2
- Índice `docs/README.md` liga roadmap + tasks; cada fase só fecha com docs + changelog
- Docs atualizadas: changelog, README (docs), roadmap

## 2026-10-06 — Dashboard responsivo + atalhos de utilizadores

- Admin: shell responsivo com menu drawer em ecrãs < 960px; KPIs/tabelas/toolbar adaptam-se a telemóvel e tablet
- Administrador: atalhos **Novo utilizador** na sidebar, topbar e dashboard (`/users#novo`)
- Perfil Utilizador (`operator`): Operação, Tipos de jogo e Mídia (sem Administração)
- Docs atualizadas: changelog, admin

## 2026-10-06 — Perfis e cadastro de utilizadores

- API: módulo `/users` (CRUD) com `RolesGuard` — só `owner`/`admin`
- Proteções: e-mail único, bloquear auto-exclusão e último `owner`
- Admin: página `/users` (criar/editar/remover) e menu **Utilizadores** só para administradores
- Labels: `owner`/`admin` → Administrador; `operator` → Utilizador
- Docs atualizadas: changelog, admin, api, domain

## 2026-10-06 — Fix API Docker: dist/main.js

- Causa: `tsconfig` da API incluía `prisma/seed.ts`, e o `nest build` emitia `dist/src/main.js` em vez de `dist/main.js`
- `apps/api/tsconfig.json`: `include` só `src/**/*` (seed continua via `tsx`)
- `apps/api/Dockerfile`: fail-fast se `dist/main.js` faltar após o build / na imagem runner
- Docs atualizadas: changelog, admin

## 2026-10-06 — Postgres e app como resources separados no Coolify

- `docker-compose.postgres.yml`: PostgreSQL 16 isolado (resource DB)
- `docker-compose.coolify.yml`: só api/admin/gateway/tv/control; exige `POSTGRES_HOST` + `POSTGRES_PASSWORD`
- Entrypoint da API: prioriza `DATABASE_URL` se existir; aguarda TCP do Postgres antes do migrate
- README com guia manual Coolify (ordem de deploy, rede, tabela de variáveis)
- Docs atualizadas: changelog, admin, database, architecture, README

## 2026-10-05 — Dockerfiles Coolify + senha admin + bootstrap

- Dockerfiles (`api`, `admin`, `tv`, `control`, `gateway`) com `npm ci` e bases do teste Coolify: `node:20-alpine`, `nginx:1.27-alpine`, `postgres:16-alpine`
- `.dockerignore` para builds mais rápidos/reprodutíveis
- API: entrypoint monta `DATABASE_URL` com senha URL-encoded; migrate + bootstrap admin/quadras no boot
- Senha admin padrão: `Paulinho@Santos` (`ADMIN_PASSWORD`)
- Docs atualizadas: changelog, admin, README

## 2026-10-05 — Gateway Dockerfile (sem bind-mount no Coolify)

- `deploy/gateway/Dockerfile` copia `nginx.conf` para a imagem
- Compose Coolify deixa de montar `./deploy/gateway/nginx.conf` (bind de arquivo no host falhava: “not a directory”)
- Docs atualizadas: changelog, admin

## 2026-10-05 — Fix build admin (params Promise Next.js 15)

- Route `apps/admin/app/api/[...path]` tipa `params` como `Promise<{ path: string[] }>` (exigência do Next.js 15)
- Corrige falha `npm run build` no deploy Coolify (`target admin: failed to solve`)
- Docs atualizadas: changelog, admin

## 2026-10-05 — Gateway nginx + WebSocket no Coolify/Cloudflare

- Serviço `gateway` (nginx) em `deploy/gateway/nginx.conf`: `/socket.io` e `/api` → API, restante → admin
- Domínio público `arena.pfstech.com.br` aponta ao gateway (não ao admin direto)
- Docs de produção: rotas Cloudflare Tunnel → `http://localhost:80`, redirect HTTPS desligado no Coolify
- Docs atualizadas: changelog, admin, architecture, README

## 2026-10-05 — Login sem pré-preenchimento + senha admin

- Formulário de login do admin começa vazio (sem e-mail/senha automáticos)
- Senha seed do administrador: `Paulo@Santos`
- API em produção aplica a senha no boot (`scripts/ensure-admin-password.js`)
- Docs atualizadas: changelog, admin, README

## 2026-10-05 — Proxy /api no admin (login produção)

- Route handler `app/api/[...path]` faz proxy em runtime para `API_INTERNAL_URL` (serviço `api`)
- Cliente admin usa same-origin no browser (`/api/...`)
- Corrige login em produção sem depender de subdomínio Cloudflare aninhado
- Docs atualizadas: changelog, admin, README, compose

## 2026-10-05 — API no path do host arena (Cloudflare SSL)

- API pública em `https://arena.pfstech.com.br/api` (evita `api.arena.*` sem certificado Universal SSL)
- Admin/TV/Control usam `NEXT_PUBLIC_API_URL` / `VITE_*` apontando para o host arena
- Docs atualizadas: changelog, admin, README, compose

## 2026-10-05 — Deploy Coolify (arena.pfstech.com.br)

- `docker-compose.coolify.yml` com postgres, api, admin, tv e control
- Dockerfiles de produção para tv/control (nginx) e ajuste do admin
- Domínios: `arena` / `api-arena` / `tv-arena` / `control-arena.pfstech.com.br`
- Docs atualizadas: changelog, admin, README

## 2026-10-05 — Identidade no QR + dashboard de cadastro

- Dashboard: formulário claro para cadastrar quadras; layout ERP estabilizado
- Controle QR: ao abrir, pede nome e cor antes de liberar +/−/reset
- Nome e cor ficam no placar da TV e no controle; limpam no fim do horário
- Docs atualizadas: changelog, api, tv-client

## 2026-10-05 — Dashboard ERP

- Shell com sidebar (Principal / Cadastros), topbar e conteúdo denso
- KPIs: quadras, em jogo, livres, pausadas, TVs online e offline
- Grade com busca, filtros, sync, alertas e inclusão rápida de quadra
- Docs atualizadas: changelog

## 2026-10-05 — Interface Forest (admin, TV, controles)

- Tipografia Outfit; paleta verde profundo + bone + âmbar
- Textos da UI reescritos em português direto (sem tom de marketing)
- Login admin com composição split; TV com pareamento em duas colunas
- Controles mobile com botões táteis e estados de erro mais claros
- Docs atualizadas: changelog

## 2026-10-05 — Fundação do sistema completo

- Monorepo npm workspaces: `api`, `admin`, `tv`, `control`, `shared`
- PostgreSQL + Prisma schema completo (estabelecimento, N quadras, TV, sessões, placar, layout, mídia, controles)
- API NestJS com auth JWT, REST, Socket.IO, rate-limit e seed demo
- Motor de pontuação compartilhado (tênis, bitênis, vôlei, simples) com testes
- Cliente TV leve com pareamento, heartbeat, layout, QR Codes e ticker
- Controles mobile A/B com +/− e reset dual
- Admin: dashboard multi-quadra, vínculo TV, sessões, layout, faixa, mídia, tipos de jogo
- Rotação de QR Codes ao iniciar/encerrar horário
- Documentação inicial em `docs/` e regra Cursor de documentação obrigatória
