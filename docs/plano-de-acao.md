# Plano de ação — análise do projeto e escopo completo

> Análise feita em 2026-11-18 sobre a `main` em `968c165`, com revisão por especialistas ECC
> (arquitetura, segurança, qualidade TypeScript e banco de dados).
> O trabalho deste plano acontece **fora da `main`**: branch `planejamento/escopo-completo`
> e branches de fase criadas a partir dele. A passagem para `main` (produção) só acontece
> quando for autorizada explicitamente.

Complementa: [roadmap.md](./roadmap.md) · [melhorias.md](./melhorias.md) · [`tasks/todo.md`](../tasks/todo.md)

---

## 1. Resumo executivo

| Indicador | Situação |
|-----------|----------|
| Funcionalidades do escopo atual (Fases 0–2.1) | **Entregues** |
| Fase 3 (Config em abas, mídia, WhatsApp OpenWA) | Código entregue; **falta validação em produção** e fechar docs |
| Itens diferidos (CRM, PIX, calendário externo, webhooks, app nativo) | **Não iniciados** |
| Typecheck API + admin | Limpo |
| Testes automatizados | 3 arquivos (9 casos) — só motor de pontuação e utilitário de mídia |
| CI / lint | **Inexistentes** (sem `.github/`, sem ESLint) |
| Vulnerabilidades de dependências (`npm audit --omit=dev`) | 10 (1 crítica `next`, 7 altas: `multer`, `prisma`, `body-parser`, `postcss`…) |
| Riscos de segurança críticos | 2 confirmados (segredo JWT de fallback, senha padrão de admin) |
| Escala horizontal | **Impossível hoje** (workers dentro da API sem lock, Socket.IO sem adapter) |

**Leitura geral:** o produto está funcionalmente rico para 1 estabelecimento e 1 instância da API.
Antes de abrir as features diferidas (CRM, PIX, calendário), é preciso uma fatia de
**endurecimento** — segurança, integridade de dados sob concorrência, testes/CI e operação
(backup/observabilidade). Essas features dependem diretamente dessa base.

---

## 2. O que já foi feito

### Core do placar
- Login JWT, RBAC Administrador (`owner`/`admin`) × Usuário (`operator`)
- Quadras, sessões (`CourtSession`), partidas e motor de pontuação compartilhado (tênis, bitênis, vôlei, simples)
- Controles A/B por QR com take-over com liberação (`claimEpoch`), desconectar, reset dual de 10 s
- Rotação de QRs no fim do horário, tolerância (`sessionGraceMin`), alerta aos 10 min

### TVs
- TV de quadra (pareamento, layout, ticker, modo `broadcast`/`match`, vídeo em tela cheia fora de jogo)
- TV de divulgação (`DisplayScreen`) com playlist (mídia + YouTube), propaganda padrão, faixa por playlist
- Redirecionamento automático quadra ↔ divulgação; desvincular TV

### Admin (ERP)
- Operação, Agenda (CRUD, check-in, iniciar, pausar, no-show, cancelar, transferir), Avaliações
- Cadastros: quadras, modalidades (com sugestão de regras por IA), vídeos/biblioteca/playlists, TVs, usuários
- Configuração em abas: Ambiente · Mídia · E-mail · Integrações · WhatsApp · Auditoria
- Branding (nome, logo, favicon), toasts de salvamento

### Integrações e automação
- Auto-start de sessão a partir da reserva
- Outbox de notificações (SMTP, WhatsApp OpenWA / Meta Cloud API, modo log) com horário comercial
- Lembrete 24 h, avaliação pós-jogo com link público
- `POST /integrations/bookings` com `X-Api-Key`
- Storage: local, rede, S3, Cloudflare R2, Google Drive OAuth
- Auditoria (`AuditLog`) em users, bookings, sessões, cadastros

### Deploy
- Coolify (2 resources: Postgres + app), Cloudflare Tunnel, gateway nginx para `/api` e `/socket.io`
- Boot da API: espera Postgres → `migrate deploy` → bootstrap → Nest

---

## 3. O que falta do escopo declarado

| Item | Origem | Estado |
|------|--------|--------|
| Smoke em produção da Fase 3 (migração `whatsappConfig`, `OPENWA_API_KEY`, Drive OAuth) | roadmap Fase 3 | pendente |
| Fechar docs da Fase 3 e marcar `done` | roadmap Fase 3 | pendente |
| CRM de clientes (nome no agendamento, histórico) | deferred | não iniciado |
| PIX / pagamentos | deferred | não iniciado |
| Calendário externo (Google Calendar) | deferred | não iniciado |
| Webhooks outbound | deferred | não iniciado |
| App nativo | deferred | não iniciado (recomendação: PWA primeiro) |

---

## 4. Achados técnicos (consolidados)

Prioridade: **P0** bloqueia produção segura · **P1** antes de novas features · **P2** melhoria contínua.

### 4.1 Segurança

| # | Pri | Achado | Onde | Correção |
|---|-----|--------|------|----------|
| S1 | P0 | Segredo JWT com fallback fixo (`dev-jwt-secret`) → qualquer um forja token `owner` se a env faltar | `apps/api/src/auth/auth.module.ts:12`, `jwt.strategy.ts:11`, `auth.service.ts:34` | Falhar no boot sem segredo (≥ 32 chars); validação central de env |
| S2 | P0 | Senha padrão de admin no repositório e no compose (`:-Paulinho@Santos`); seed imprime a senha no log | `docker-compose.coolify.yml:30`, `docker-compose.yml:37`, `prisma/seed.ts:47,145`, `README.md` | `ADMIN_PASSWORD` obrigatório (`:?`), remover do README, **trocar a senha em produção** (está no histórico git) |
| S3 | P0 | Upload sem allowlist de tipo; SVG servido na mesma origem → XSS que rouba token do `localStorage` | `media/media.controller.ts:117-140,181`, `media.service.ts:113-114` | Allowlist MIME + magic bytes; SVG sanitizado ou `attachment` + CSP `sandbox`; `nosniff` |
| S4 | P0 | SSRF em `POST /media/from-url` (`redirect: 'follow'`, sem bloqueio de IP interno) | `media/media.service.ts:455-470` | Resolver DNS, bloquear IPs privados/loopback/link-local, redirects manuais, limite em streaming |
| S5 | P0 | Pareamento de TV: código de 4 caracteres, qualquer socket entra em `pairing:<code>` e recebe o `deviceToken` | `common/crypto.util.ts:5`, `tv/tv.controller.ts:22`, `realtime.gateway.ts:50-57`, `tv.service.ts:106` | Código ≥ 8, nonce secreto da TV no join, throttle rígido, token só para o socket criador |
| S6 | P1 | Login sem proteção contra força bruta (só throttle global 120/min) | `auth/auth.controller.ts:11` | `@Throttle` 5/min por IP+e-mail, lockout progressivo |
| S7 | P1 | Access token de 8 h sem revogação; refresh emitido mas nunca usado; `validate()` não consulta o banco | `auth/auth.service.ts:34-38`, `jwt.strategy.ts:19` | Validar usuário no banco, TTL curto + refresh real, cookie `httpOnly` |
| S8 | P1 | SSRF configurável (LLM `baseUrl`, OpenWA `baseUrl`) | `game-types.service.ts:239`, `whatsapp/openwa.client.ts:24,35` | Allowlist / bloqueio de IP privado |
| S9 | P1 | Segredos em texto puro no banco (SMTP, OpenWA, Drive, S3, `apiKey`) | `prisma/schema.prisma:76-85`, `bookings.service.ts:546` | Cifra AES-GCM com chave em env; `apiKey` como hash |
| S10 | P1 | CORS `*` no WebSocket | `realtime/realtime.gateway.ts:21` | Usar `CORS_ORIGIN` |
| S11 | P1 | Sem headers de segurança (helmet/CSP/HSTS), sem `limit_req` no nginx, `client_max_body_size 200M` | `main.ts`, `deploy/gateway/nginx.conf` | helmet + headers no gateway |
| S12 | P1 | Token do QR aprova a própria tomada; `claimEpoch` opcional; token sem TTL | `controls/controls.controller.ts:14-100` | `claimEpoch` obrigatório, TTL, aprovação só pelo dono atual |
| S13 | P1 | Dependências vulneráveis (`next` crítica, `multer` 1.x, `prisma`, `nodemailer`…) | `package-lock.json` | `npm audit fix` + `multer` 2.x; auditoria no CI |
| S14 | P2 | `operator` com escrita excessiva (mídia, quadras, layout, playlists, LLM pago) | vários controllers | `@Roles` mais restritivo |
| S15 | P2 | XSS via `innerHTML` com `courtName` no controle | `apps/control/src/main.js:174` | `textContent` |
| S16 | P2 | Proxy do admin aceita `%2e%2e` no path | `apps/admin/app/api/[...path]/route.ts:13` | Rejeitar `..`, allowlist |
| S17 | P2 | Mídia pública sem URL assinada; `Range` sem limite; extensão não sanitizada | `media.controller.ts:165,205,236-262`, `media.service.ts:114` | URLs assinadas com TTL, `[a-z0-9]{1,5}` |
| S18 | P2 | Imagem OpenWA `:latest` | `docker-compose.coolify.yml:49` | Fixar versão/digest |

### 4.2 Integridade de dados e concorrência

| # | Pri | Achado | Onde | Correção |
|---|-----|--------|------|----------|
| D1 | P0 | Placar com read-modify-write sem lock → pontos perdidos em cliques simultâneos | `matches/matches.service.ts:95-130` | `SELECT … FOR UPDATE` ou coluna `version` com update condicional |
| D2 | P0 | Idempotência quebrada: `match.update` antes do `scoreEvent.create`; P2002 dentro da transação aborta/duplica | `matches.service.ts:106-130` | Criar `ScoreEvent` primeiro (chave única) e só depois atualizar |
| D3 | P1 | Overlap de reservas garantido só na aplicação (check-then-insert) | `bookings/bookings.service.ts:582-605` | `EXCLUDE USING gist (courtId, tstzrange)` via SQL manual + `timestamptz`; erro 23P01 → 409 |
| D4 | P1 | Duas sessões ativas possíveis na mesma quadra | `sessions.service.ts:61-69` | Índice único parcial `WHERE status IN ('active','paused')` |
| D5 | P1 | Take-over: checagem de `claimEpoch` e ação não atômicas; reset apagado antes do score | `controls/controls.service.ts:222-395` | `updateMany` condicional por epoch numa transação |
| D6 | P1 | Workers (`setInterval`) sem lock nem proteção de reentrância → notificação duplicada / sessão duplicada com 2 réplicas | `notifications.service.ts:20,213-232`, `bookings.service.ts:42`, `sessions.service.ts:38` | Claim `FOR UPDATE SKIP LOCKED` + status `processing`/`lockedAt`; advisory lock de líder |
| D7 | P1 | Erros engolidos (`catch {}`), `void` sem `.catch` → falhas invisíveis | `sessions.service.ts:212,235`, `bookings.service.ts:133,335`, `media.service.ts:121,545`, TV/control | Logar sempre; ESLint `no-floating-promises`/`no-empty` |
| D8 | P1 | Cascades perigosos (apagar quadra apaga histórico de reservas) e sem soft delete | `schema.prisma:205` | `Restrict` + `deletedAt` em Court/Booking/User/GameType |
| D9 | P2 | Índices faltantes (outbox parcial `pending`, `AuditLog(establishmentId, entityType, entityId, createdAt)`, FKs sem índice) | `schema.prisma` | Migração de índices |
| D10 | P2 | Sem retenção (ScoreEvent com score completo por evento, AuditLog, outbox, tokens) e AuditLog pode gravar senhas no `before/after` | `schema.prisma:421-424` | Job de purge, redigir segredos no audit |

### 4.3 Qualidade de código e testes

| # | Pri | Achado | Correção |
|---|-----|--------|----------|
| Q1 | P0 | Sem CI | GitHub Actions: install, typecheck, lint, testes, `npm audit`, build |
| Q2 | P1 | Testes cobrem só o motor de pontuação | Unit + integração com Postgres (ver §5 Fase 5) + E2E Playwright dos 3 fluxos críticos |
| Q3 | P1 | Sem ESLint/Prettier | ESLint TS com `no-floating-promises`, `no-empty`, `no-explicit-any` |
| Q4 | P1 | Env sem validação central (33 usos de `process.env`) | `@nestjs/config` + schema zod; falhar no boot |
| Q5 | P2 | Arquivos gigantes: `settings/page.tsx` 1676, `media.service.ts` 1134, `tv/main.js` 1125, `agenda/page.tsx` 709, `bookings.service.ts` 606 | Quebrar por aba/provedor/módulo; TV e control para TypeScript |
| Q6 | P2 | DTOs inline sem class-validator nos controles; datas sem checar `Invalid Date` | DTOs com decorators |
| Q7 | P2 | `forwardRef` circular Sessions ↔ Matches ↔ Feedback ↔ Realtime | Eventos de domínio (`EventEmitter2`) |
| Q8 | P2 | Admin faz polling (dashboard, quadra, topbar) | Sala Socket.IO `est:{id}` com eventos |

### 4.4 Infraestrutura e operação

| # | Pri | Achado | Correção |
|---|-----|--------|----------|
| I1 | P0 | Sem rotina de backup do Postgres nem do volume de uploads | Backup agendado no Coolify → R2/S3 externo, retenção 7d/4s/3m, dumps cifrados, **teste de restauração** |
| I2 | P1 | Sem observabilidade (só `Logger` do Nest) | Logs JSON (pino), Sentry, healthcheck no compose, alerta de uptime |
| I3 | P1 | `migrate deploy` em cada boot de instância | Passo único de release |
| I4 | P2 | Escala horizontal impossível (workers in-process, Socket.IO sem adapter, throttler em memória) | Decisão: assumir 1 réplica oficialmente **ou** pg-boss + adapter Redis |

---

## 5. Plano de ação por fases

Cada fase vira uma branch `fase-N/<nome>` a partir de `planejamento/escopo-completo`, com PR para
esse branch de integração. **Nada vai para `main` sem ordem explícita.** Critério de pronto
(mantido do roadmap): código + testes + docs + changelog + estado no roadmap.

Estimativas em dias de desenvolvimento (1 dev), aproximadas.

### Fase 3.1 — Fechar Fase 3 (1 d)
- [ ] Smoke em produção: migração `whatsappConfig`, `OPENWA_API_KEY`, Drive OAuth, envio real de lembrete e avaliação
- [ ] Atualizar docs e marcar Fase 3 `done`

**Aceite:** checklist pós-deploy do README + envio WhatsApp real registrado no outbox como `sent`.

### Fase 4 — Segurança P0/P1 (5–7 d) · **concluída 2026-11-18** (branch `fase-4/seguranca`)
- [x] S1/Q4: validação de env no boot (JWT, `ADMIN_PASSWORD`, `CORS_ORIGIN`, `DATA_ENCRYPTION_KEY`); fallbacks removidos
- [x] S2: senha padrão removida de compose/README/seed — **falta rotacionar a senha e o `JWT_SECRET` em produção (ação manual no Coolify)**
- [x] S3/S17: magic bytes, SVG seguro, `nosniff`, extensão sanitizada, `Range` limitado, `/media/files` só serve mídia
- [x] S4/S8: `safeFetch` no from-url; allowlist do OpenWA. (LLM: URL vem só de env — não era explorável)
- [x] Extra: pastas `localPath/networkPath` restritas (antes um admin podia apontar para qualquer pasta do servidor e lê-la via `/media/files`)
- [x] S5: código de 6 caracteres + segredo de pareamento + throttle
- [x] S6/S7 (parcial): throttle + bloqueio progressivo; token revalidado no banco; refresh não usado removido. **Pendente**: cookie `httpOnly` no lugar do `localStorage` (→ Fase 7)
- [x] S10/S11: CORS do socket, helmet, headers e `limit_req` no gateway, IP real (`CF-Connecting-IP`)
- [x] S12: chave de posse (`claimKey`) — o `claimEpoch` era visível a quem tinha o QR
- [x] S13: `multer` 2.x, `next` 15.5.29 (sem a crítica). **Pendente**: `postcss` via `next` (só build, exige `next` 16) e `deepmerge-ts` via Prisma CLI (não alcançável) → reavaliar na Fase 7
- [x] S9: segredos cifrados (AES-256-GCM) + `apiKey` em hash, migração automática
- [x] S15: XSS do `courtName` no controlo

**Revisão ECC pós-implementação (corrigido):** SSRF via IPv6 mapeado/NAT64/6to4 (agora `net.BlockList`), `apiKey` em hash aceita como credencial, `pendingClaimId` vazando por WebSocket, SVG com prefixo de namespace/`<set>`/`&#…`, bloqueio de login usado para travar a conta de terceiros (agora por e-mail+IP), TV que caía durante o pareamento perdia o token (agora reentrega por 5 min), symlink na pasta de armazenamento (`realpath`), tempo total no download.

**Pendências conscientes (baixa):** se a `DATA_ENCRYPTION_KEY` mudar, o campo ilegível vira vazio e o próximo salvar grava vazio (colar a credencial de novo); `claimKey` e segredo de pareamento derivam de `JWT_SECRET` — rotacioná-lo obriga a novo scan dos QR e novo pareamento de TVs **em curso** (TVs já vinculadas não são afetadas); CSP do admin (Next) fica para a Fase 7.

**Não verificado localmente:** `nginx -t` do gateway (Docker parado) e fluxo ponta a ponta com Postgres — validar em staging antes de ir para `main`.

### Fase 5 — Integridade, concorrência e testes (6–8 d) · **concluída 2026-11-18** (branch `fase-5/integridade`)
- [x] D1/D2: placar com `SELECT … FOR UPDATE` na partida; `ScoreEvent` gravado antes do placar (retry idempotente não pontua 2× nem dá 500)
- [x] D3/D4: advisory lock por quadra nas escritas de reservas + constraint `booking_no_overlap` (`tsrange`, `btree_gist`) + índice único parcial `court_session_one_active`. Usado `tsrange` sobre as colunas atuais (`timestamp`) em vez de migrar tudo para `timestamptz`
- [x] D5: take-over num único UPDATE condicional por `claimEpoch`/pedido; ponto revalida a posse dentro da transação do placar; reset dual só é cancelado depois de o ponto entrar
- [x] D6: outbox com claim `FOR UPDATE SKIP LOCKED` → `processing` + `lockedAt` + `claimId` + reaper (30 min); `WorkerLock` (lease em `WorkerLease` + sem reentrância) no outbox, auto-start e expiração de sessões
- [x] Revisão ECC: lease em vez de transação longa (esgotava o pool), `NOW()` em UTC explícito (atrasaria lembretes 3 h com o banco noutro fuso), `claimId` no outbox, aviso de integridade no arranque e no `/health`
- [x] D7: catches silenciosos e `void` sem `.catch` substituídos por log
- [x] D9: índices (`AuditLog`, `ControlToken.sessionId`, `Match.sessionId`, outbox parcial `pending`, reservas ativas sem sessão)
- [ ] D8: soft delete + `Restrict` → **movido para a Fase 7** (mexe em todas as listagens e na UX de exclusão)
- [x] Q1/Q3: GitHub Actions (`.github/workflows/ci.yml`) + ESLint com `no-floating-promises`/`no-empty`
- [x] Q2: 8 testes de integração com Postgres (pontos paralelos, idempotência, take-over, ponto de aparelho substituído, reservas paralelas, constraint, sessões paralelas, outbox com 2 workers). Confirmado que o teste dos pontos **falha** no código antigo
- [ ] E2E Playwright → **movido para a Fase 6** (precisa da stack completa em Docker; o CI já cobre a lógica com Postgres real)

**Aceite:** CI verde obrigatório para merge no branch de integração; testes de corrida passando.

### Fase 6 — Operação e observabilidade (3–4 d) · **concluída 2026-11-18** (branch `fase-6/operacao`)
- [x] I1: sidecar de backup (`deploy/backup`): `pg_dump` + uploads, GPG AES-256, S3/R2, retenção 14 d, healthcheck; restauro **testado** (S3 simulado → banco novo; frase errada recusada). Runbook em [operacao.md](./operacao.md)
- [x] I2: logs JSON (pino) com `X-Request-Id` e sem segredos (verificado ao vivo); Sentry opcional sem PII; healthchecks em todos os serviços; `/__health` nos nginx. **Monitor externo**: configurar fora do servidor (passo manual, ver runbook)
- [x] I3: `RUN_MIGRATIONS` no entrypoint
- [x] D10: worker de retenção (outbox, auditoria, eventos de pontuação, tokens, pareamentos) + redação de segredos na auditoria
- [x] S18: OpenWA fixo em `0.30.3`
- [x] I4: [ADR 0001](./adr/0001-replicas-da-api.md) — uma réplica por agora, caminho para escalar documentado
- [x] E2E Playwright (vindo da Fase 5): login admin, senha errada, pareamento da TV → horário → pontos → take-over → QR forjado recusado → fim do horário. No CI
- [x] Extra: `nginx -t` do gateway validado (pendência da Fase 4)

### Fase 7 — Refatoração estrutural (4–6 d) · **concluída 2026-11-18** (branch `fase-7/refatoracao`)
- [x] Q5: `settings/page.tsx` 1676 → 105 linhas (6 componentes de aba); `media.service.ts` 1145 → ~550 (backends por provedor em `media/storage/`); `tv/main.js` 1149 → 47 (16 módulos ES com JSDoc). Feito em paralelo por agentes ECC, integrado e validado por E2E
- [x] S7: sessão do painel em cookie `HttpOnly` + `SameSite=Strict` + cabeçalho anti-CSRF nas escritas; `localStorage` sem token; `POST /auth/logout`
- [x] CSP do painel (produção)
- [x] S16: proxy do admin recusa `..`/segmentos inválidos e só repassa cabeçalhos necessários (cookie, CSRF, Set-Cookie de volta)
- [x] S14: sugestão por IA (paga) e importar de URL só para administradores (UI e API). Restantes cadastros mantêm a regra documentada (operador cria/edita, não apaga)
- [x] Q6: DTOs — `emailConfig` validado campo a campo, `mediaConfig`/`whatsappConfig` só valores simples e ≤ 16 KB, horário comercial e fuso validados; datas e `take` inválidos → 400 em vez de 500
- [x] D8 (vindo da Fase 5): quadra com histórico é **arquivada** (some das listas/TV, histórico intacto), sem histórico é apagada; modalidade usada em partidas antigas é arquivada; FK `NO ACTION` em reservas/sessões/partidas → quadra
- [x] Q8: painel em tempo real — sala `est:{id}` autenticada pelo cookie; dashboard, detalhe da quadra e topbar recarregam no evento (polling só de reserva, 60–120 s)
- [x] Revisão ECC: 9 correções (socket entre contas, logout que não invalidava, arquivados acessíveis por id, cookie malformado, Origin no socket, `COOKIE_SECURE`, corrida na exclusão, `..` em caminhos)
- [ ] Q7: eventos de domínio no lugar de `forwardRef` → **adiado** (muita mudança para pouco ganho agora; os ciclos estão estáveis e cobertos por testes)
- [ ] `next` 16 (fecha o aviso do `postcss`, só build) → **adiado** para uma atualização dedicada

### Fase 8 — Fundação multi-tenant + CRM de clientes (6–8 d)
- [ ] Contexto de tenant por guard/extensão Prisma; `establishmentId` em CourtSession/Match/ScoreEvent
- [ ] `Membership(userId, establishmentId, role)` + papel superadmin (se houver plano SaaS)
- [ ] Entidade `Customer` (telefone normalizado único por estabelecimento), migração de `Booking.customer*` → `customerId`
- [ ] Autocomplete de cliente na Agenda, ficha com histórico de reservas, avaliações, no-shows
- [ ] LGPD: consentimento, opt-out WhatsApp, exportação/exclusão de dados do cliente

### Fase 9 — Pagamentos / PIX (8–10 d)
- [ ] Preço por quadra/modalidade/horário (`priceCents`)
- [ ] Módulo `payments` com interface `PaymentProvider` (Asaas / Mercado Pago / Efí — **decisão pendente**)
- [ ] `Payment` + `PaymentEvent` (append-only), valores em centavos
- [ ] Webhook de entrada com assinatura + idempotência por `providerEventId`
- [ ] Reserva `pending_payment` → `scheduled`, expiração por job, bloqueio temporário do horário (mesma constraint)
- [ ] Relatório financeiro no admin; reembolso/cancelamento

### Fase 10 — Calendário externo e webhooks outbound (5–6 d)
- [ ] Google Calendar: OAuth com tokens cifrados, push via outbox, pull com `syncToken`, `externalId`
- [ ] `WebhookDelivery` com assinatura HMAC, retry e painel de entregas

### Fase 11 — Canal do cliente (a definir)
- [ ] Página pública de reserva (com PIX da Fase 9)
- [ ] PWA instalável antes de app nativo; app nativo só se a PWA não atender

### Sequência e dependências

```
3.1 ─► 4 (Segurança) ─► 5 (Integridade + CI) ─► 6 (Operação) ─► 8 (Tenant + CRM) ─► 9 (PIX) ─► 10 ─► 11
                                     └──────► 7 (Refatoração, em paralelo a partir da 5)
```

Total estimado até a Fase 10: **~40–55 dias de desenvolvimento**.

---

## 6. Decisões pendentes (do responsável pelo produto)

1. **Modelo de negócio:** um único estabelecimento ou SaaS para vários? (define o tamanho da Fase 8)
2. **Escala:** aceitar 1 réplica da API por enquanto ou já preparar escala horizontal (Redis)?
3. **Provedor de pagamento PIX:** Asaas, Mercado Pago, Efí ou outro?
4. **Canal do cliente:** reserva pública online entra no escopo? Antes ou depois do PIX?
5. **WhatsApp:** manter OpenWA (não oficial, risco de bloqueio) ou migrar para Meta Cloud API oficial?

---

## 7. Fluxo de trabalho e passagem para produção

- Branch de integração: `planejamento/escopo-completo` (worktree `../ArenaSport-escopo`)
- Uma branch por fase; PR para o branch de integração com CI verde e revisão (`ecc:code-review`, `ecc:security-reviewer`)
- `main` = produção (Coolify faz deploy a partir dela) — **merge somente quando autorizado**
- Antes do merge para `main`: rodar checklist pós-deploy em ambiente de staging, se disponível
