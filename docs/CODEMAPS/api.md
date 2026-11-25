<!-- Generated: 2026-11-24 | Token estimate: ~650 -->

# API — `apps/api`

Padrão: Controller → Service → `PrismaService` + `AuditService` nas mutações.  
Guards: `JwtAuthGuard`, `RolesGuard`, `ThrottlerGuard` (120/min global).

## Módulos signage

| Módulo | Responsabilidade | Arquivos-chave |
|--------|------------------|----------------|
| `displays/` | CRUD TV, pair, heartbeat, `buildState`, status | `displays.service.ts` |
| `units/` | CRUD Unidade + asserts de licença | `units.service.ts` |
| `schedules/` | CRUD + `resolveActivePlaylistId`, `bumpUnit` | `schedules.service.ts` |
| `license/` | HMAC key, activate, status, asserts | `license.service.ts` |
| `playlists/` | CRUD + `resolveItems` → URLs playback | `playlists.service.ts` |
| `media/` | Upload/replace/delete + `playback/:id` | `media.service.ts`, `media.controller.ts` |
| `realtime/` | Pairing WS, revoke, rooms | `realtime.gateway.ts` |
| `establishments/` | timezone, default playlist, mediaConfig | |

## Rotas (signage)

```
POST /api/auth/login
GET  /api/displays/status          → statusSummary
POST /api/displays/heartbeat       → público (deviceToken) → buildState
*    /api/displays/*               → CRUD + pair
*    /api/units/*
*    /api/schedules/*
*    /api/playlists/*
*    /api/media/*  + GET /api/media/playback/:id
GET  /api/license | POST …/activate | PATCH …/license
```

## Arena ainda montada

`courts`, `bookings`, `notifications` (+ workers), `whatsapp`, `controls`, `matches`…  
`productMode()` em `config/env.ts` **só** usado no bootstrap — não condiciona `app.module.ts`.

## Workers

`WorkerLease` + outbox / auto-start / retention — relevantes a arena; em signage ainda carregam.

## Riscos (ver mapa arquiteto)

- Heartbeat sem `@SkipThrottle` + `trust proxy` → IP compartilhado
- `PATCH /license` acessível ao `owner` do cliente
- Sem `LICENSE_SIGNING_SECRET` a ativação de chave falha (não há segredo de teste)
