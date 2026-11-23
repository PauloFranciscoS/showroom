# Arquitetura

## Stack

- **API**: NestJS + Socket.IO + Prisma + PostgreSQL (`apps/api`)
- **Admin**: Next.js App Router (`apps/admin`)
- **TV**: HTML/CSS/JS + Vite, bundle mínimo (`apps/tv`)
- **Controle QR**: páginas mobile leves (`apps/control`)
- **Shared**: tipos, eventos WS e motor de pontuação (`packages/shared`)

Evolução planeada (agenda, TVs de divulgação, notificações, avaliações): ver [roadmap.md](./roadmap.md).

## Modelo operacional

1 estabelecimento → N quadras. Cada quadra tem:

- 1 TV vinculada permanentemente (`TvDevice.deviceToken`)
- 2 controles (slots A e B) sempre vinculados àquela TV
- Room WebSocket exclusiva `court:{courtId}`

## Fluxo de dados

```
Admin (REST) ──┐
Controle A/B ──┼──► NestJS API + Gateway ──► PostgreSQL
TV (WS)     ◄──┘         │
                         └── broadcast state:update → TV
```

## Produção (borda)

Dois resources Coolify no mesmo Environment: Postgres (`docker-compose.postgres.yml`) e App (`docker-compose.coolify.yml`).

```
Internet → Cloudflare Tunnel → Coolify proxy (:80)
  ├─ arena.pfstech.com.br      → gateway (nginx)
  │    ├─ /socket.io/*  → api:3001
  │    ├─ /api/*        → api:3001
  │    └─ /*            → admin:3000
  ├─ tv-arena.pfstech.com.br   → tv:80
  └─ control-arena.pfstech.com.br → control:80

Rede Docker Coolify:
  api ──POSTGRES_HOST──► postgres (resource arenasport-db)
  api ──OPENWA_BASE_URL──► openwa:2785 (WhatsApp gateway; sem domínio público)
```

OpenWA: imagem `ghcr.io/rmyndharis/openwa`; API key em `/app/data/.api-key` → `OPENWA_API_KEY`.

## Confiabilidade

- Heartbeat TV a cada 15s
- Reconexão Socket.IO com backoff + `state:sync`
- Idempotency-Key nas ações de placar; placar com lock da partida (`SELECT … FOR UPDATE`) — cliques simultâneos não perdem pontos
- Reservas: advisory lock por quadra + constraint `booking_no_overlap`; no máximo uma sessão ativa por quadra (`court_session_one_active`)
- Workers (outbox, auto-start, expiração) com `WorkerLock`: lease na tabela `WorkerLease` (um executor entre réplicas, sem prender conexão) e sem reentrância; outbox reclamada com `FOR UPDATE SKIP LOCKED` + `claimId`
- `/api/health` devolve `integrity.missing` — lista vazia = constraint/índice de integridade presentes
- Ainda **1 réplica recomendada**: Socket.IO sem adapter Redis e throttler em memória (decisão I4 na Fase 6)
- Rate-limit global e nos endpoints de controle
- Uma TV ativa por quadra (novo pareamento substitui a anterior)
- Boot da API (Docker/Coolify): aguarda Postgres → `DATABASE_URL` (URL-encoded) → `prisma migrate deploy` → bootstrap admin/quadras → Nest
