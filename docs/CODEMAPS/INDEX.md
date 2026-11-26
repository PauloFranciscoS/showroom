<!-- Generated: 2026-11-24 | Source: code + docs scan | Token estimate: ~700 -->

# CODERMAPS — GradeVivo (signage)

Mapas enxutos para navegação de código. **Código manda**; estes arquivos são índices.

## Diagrama (lojista → TV)

```
Lojista ──► Admin (Next.js) ──► Gateway nginx
                                  ├─ /api,/socket.io ──► API (NestJS)
                                  │                         ├─ Postgres
                                  │                         └─ R2 (proxy playback)
                                  └─ /* ──► Admin
TV (?mode=display) ── heartbeat REST 15s ──► API.buildState
                 └── Socket.IO (só pareamento / TV_UNPAIRED)
```

## Apps

| Path | Papel em signage |
|------|------------------|
| `apps/api` | Auth, mídia, playlists, units, schedules, displays, license, WS |
| `apps/admin` | Painel (menu filtrado por `PRODUCT_MODE`) |
| `apps/tv` | Display + pareamento |
| `apps/control` | Arena only — não usado |
| `packages/shared` | Tipos (`DeviceStatusSummary`, `License*`) |
| `deploy/gateway` | nginx edge |
| `docker-compose.coolify.josepan.yml` | Stack 1-cliente |

## Índice dos mapas

| Arquivo | Conteúdo |
|---------|----------|
| [api.md](./api.md) | Módulos Nest signage |
| [admin.md](./admin.md) | Rotas App Router |
| [tv.md](./tv.md) | Cliente display |
| [data-model.md](./data-model.md) | Entidades Prisma |
| [content-resolution.md](./content-resolution.md) | `buildState` + versões |
| [licensing.md](./licensing.md) | Chave e enforcement |
| [integrations.md](./integrations.md) | R2, Coolify, Socket.IO |

## Manutenção

Atualizar o mapa **na mesma mudança** que altera rotas, entidades, resolução de conteúdo ou licença. Cabeçalho `Generated:` + commit quando possível.

Wiki: [docs/README.md](../README.md) · produto: [signage.md](../signage.md)
