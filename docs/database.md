# Banco de dados

PostgreSQL 16. ORM: Prisma (`apps/api/prisma/schema.prisma`).

## Ambientes

| Ambiente | Como sobe |
|----------|-----------|
| Local | `docker compose up -d postgres` (`docker-compose.yml`) |
| Coolify | Resource separado: `docker-compose.postgres.yml` (app em `docker-compose.coolify.yml`) |

No Coolify, `POSTGRES_HOST` da API aponta para o hostname interno do resource Postgres (mesma rede Docker). Senha: mesmo `POSTGRES_PASSWORD` nos dois resources. Guia completo: [README](../README.md#produção-coolify--stack-com-serviços-separados).

## Principais tabelas

| Tabela | Função |
|--------|--------|
| Establishment, User | Multi-tenant; `logoUrl`; `defaultPlaylistId`; `apiKey`; `emailConfig`; `mediaConfig`; `autoStartSessions`; `sessionGraceMin`; `preGameLeadMin` |
| Court | Quadras do estabelecimento |
| TvDevice | 1:1 com Court (TV de jogo) |
| Playlist | Playlists reutilizáveis (items JSON); `tickerMessage` opcional (rodapé TV em propaganda) |
| DisplayScreen | TV de divulgação (`playlistId` + playlist JSON legado) |
| Booking | Reservas de agenda (`externalId` único por estabelecimento) |
| NotificationOutbox | Fila e-mail/WhatsApp |
| FeedbackRequest | Avaliações pós-horário |
| GameType | Regras JSON |
| CourtSession | Horários operacionais (podem ligar a Booking) |
| Match, ScoreEvent | Partidas e eventos de placar |
| ControlSlot, ControlToken | Controles A/B; `claimEpoch`; pedido pendente (`pendingClaim*`); handoff (`handoffClaimId`/`handoffEpoch`/`handoffExpiresAt`) |
| Establishment.whatsappConfig | JSON OpenWA/Meta/log + textos lembrete/avaliação (`20261007180000_whatsapp_config`) |
| Court.playlistId | Playlist opcional na TV da quadra (`20261008120000_court_playlist`); exclui `mediaAssetId` |
| DisplayLayout, TickerItem, MediaAsset | Apresentação; `MediaAsset.sourceUrl`, `storageProvider` |
| AuditLog | Auditoria (users, bookings, sessões, cadastros, establishment) |
| ResetIntent, PairingRequest | Reset dual e pareamento |

Migrações: … `20261007120000_auto_start_sessions`, `20261007140000_court_session_status_endsat_idx`, `20261007150000_brand_playlists_cloudflare` (`logoUrl`, `Playlist`, `DisplayScreen.playlistId`).

## Comandos

```bash
npm run docker:up          # sobe Postgres (e opcionalmente api/admin)
npm run db:generate
npm run db:migrate         # prisma migrate deploy
# desenvolvimento:
npm run prisma:migrate:dev -w @arenasport/api
npm run db:seed
```

Connection string local: `postgresql://arenasport:arenasport@localhost:5432/arenasport`

Em Docker/Coolify a API monta `DATABASE_URL` no entrypoint (senha URL-encoded) a partir de `POSTGRES_*`, ou usa `DATABASE_URL` se já estiver definida.

## Garantias no banco (Fase 5)

Migração `20261118120000_integrity_constraints` (SQL manual — **não remover** ao gerar migrações com `prisma migrate dev`, o Prisma não modela estas peças):

| Objeto | Garante |
|--------|---------|
| `booking_no_overlap` (EXCLUDE gist, `btree_gist`) | Reservas `scheduled`/`checked_in` da mesma quadra não se sobrepõem (`tsrange [startsAt, endsAt)`) |
| `court_session_one_active` (índice único parcial) | No máximo uma `CourtSession` `active`/`paused` por quadra |
| `NotificationOutbox_pending_scheduledFor_idx` | Worker do outbox lê só pendentes |
| `Booking_active_startsAt_idx` | Auto-start lê só reservas ativas sem sessão |

Se já existirem dados que violem a regra, a migração **não falha**: emite `WARNING` e não cria o objeto (a aplicação continua protegida pelos advisory locks). Corrija os dados e reaplique o `CREATE` da migração.

`NotificationStatus` ganhou `processing`; `NotificationOutbox.lockedAt` + `claimId` (só quem reclamou fecha a linha; reaper devolve a `pending` após 30 min). Tabela `WorkerLease` (lease dos workers periódicos).

No arranque, `IntegrityCheckService` regista **erro** se `booking_no_overlap` ou `court_session_one_active` faltarem, e o `/api/health` mostra-os em `integrity.missing`.

**Fuso:** as colunas são `timestamp` sem fuso com valores UTC (Prisma). SQL manual compara sempre com `NOW() AT TIME ZONE 'UTC'` — funciona com o servidor em qualquer fuso (testado com `America/Sao_Paulo`).

## Testes de integração

```bash
docker run -d --name arenasport-test-pg -e POSTGRES_USER=arena -e POSTGRES_PASSWORD=arena_test -e POSTGRES_DB=arena_test -p 55432:5432 postgres:16-alpine
DATABASE_URL=postgresql://arena:arena_test@localhost:55432/arena_test npx prisma migrate deploy   # em apps/api
TEST_DATABASE_URL=postgresql://arena:arena_test@localhost:55432/arena_test npm run test:int -w @arenasport/api
```

O banco de teste é **apagado** (TRUNCATE) a cada teste — nunca aponte `TEST_DATABASE_URL` para dados reais.
