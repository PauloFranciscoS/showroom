<!-- Generated: 2026-11-24 | Token estimate: ~400 -->

# Integrações

## Cloudflare R2

- Backend: `media/storage/s3.storage.ts`
- Config: `Establishment.mediaConfig` + `MEDIA_FOLDER=<cliente>`
- Playback: `GET /api/media/playback/:id` (Range, proxy Node) — `Cache-Control: private`
- Sem `publicBaseUrl` obrigatório

## Coolify

- Painel: `https://painel.pfstech.com.br`
- 1 recurso = compose `docker-compose.coolify.josepan.yml`
- Build args: `PRODUCT_MODE`, `BRAND_NAME`, `NEXT_PUBLIC_*`, `VITE_*` → **Rebuild**
- Domínios: gateway = painel; tv = host TV; api vazio
- Regras: subdomínio 1 nível, `https://`, DNS proxied

## Socket.IO

- `realtime.gateway.ts` — sem Redis adapter → **1 réplica** (ADR `0001-replicas-da-api.md`)
- Eventos signage: pairing join/paired, `TV_UNPAIRED`
- Conteúdo **não** é push — só heartbeat

## Observabilidade

- pino + Sentry em `observability/`
