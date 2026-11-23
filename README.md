# Sinalização

Sistema de **sinalização digital para lojas** (padarias, farmácias, comércio): TVs de divulgação exibindo promoções, cardápio e avisos, geridas por um painel simples. A mídia (imagens/vídeos) fica no **Cloudflare R2**, numa pasta por cliente.

Modelo de operação: **um repositório, um deploy por cliente**. Cada cliente é um ambiente isolado no Coolify (domínio, banco e pasta R2 próprios). O cliente usa o ambiente; o código fica num lugar só.

> Base técnica: motor do ArenaSport rodando em `PRODUCT_MODE=signage`, que esconde tudo que é de arena (quadras, placar, controles) e deixa só o essencial de sinalização: **Mídia, Playlists, TVs de divulgação, Usuários, Configuração**.

## Como entra um cliente novo

1. **Postgres** (resource Coolify) — `docker-compose.postgres.yml`, `POSTGRES_DB=<cliente>`.
2. **App** (resource Coolify) — copie `docker-compose.josepan.yml` → `docker-compose.<cliente>.yml`, troque `josepan`/`JosePan` e os domínios.
3. **Env** — baseie-se em `.env.josepan.example`: `BRAND_NAME`, `ESTABLISHMENT_NAME`, domínios, segredos. `PRODUCT_MODE=signage` já é o padrão.
4. **Mídia (R2)** — no painel, Configuração → Mídia: provider Cloudflare, bucket, credenciais R2, `publicBaseUrl` (`https://pub-….r2.dev`) e **pasta = nome do cliente** (ex.: `josepan`).
5. Parear a TV (`tv-<cliente>…/?mode=display`) e montar a playlist.

Primeiro cliente (exemplo completo): **JosePan** — ver [`docs/deploy-josepan.md`](docs/deploy-josepan.md) e as peças em [`deploy/demo/josepan/`](deploy/demo/josepan).

## Estrutura

```
apps/api       NestJS + Prisma + Socket.IO   (modo signage no bootstrap)
apps/admin     Painel Next.js                (menu/marca por PRODUCT_MODE/BRAND_NAME)
apps/tv        Cliente TV                     (?mode=display = vitrine em tela cheia)
packages/shared Tipos
docker-compose.josepan.yml    App do 1º cliente (template para os próximos)
docker-compose.postgres.yml   Postgres por cliente
.env.josepan.example          Variáveis do 1º cliente
```

## Desenvolvimento local

```bash
cp .env.example .env            # defina ADMIN_PASSWORD e PRODUCT_MODE=signage
docker compose up -d postgres
npm install
npm run build:shared && npm run db:generate
npm run prisma:migrate:dev -w @arenasport/api -- --name init
npm run dev:api & npm run dev:admin & npm run dev:tv
```

Config e operação detalhadas em [`docs/`](docs/README.md).
