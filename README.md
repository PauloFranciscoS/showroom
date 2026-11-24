# Sinalização

Sistema de **sinalização digital para lojas** (padarias, farmácias, comércio): TVs de divulgação exibindo promoções, cardápio e avisos, geridas por um painel simples. A mídia (imagens/vídeos) fica no **Cloudflare R2**, numa pasta por cliente.

Modelo de operação: **um repositório, um deploy por cliente**. Cada cliente é um ambiente isolado no Coolify (domínio, banco e pasta R2 próprios). O cliente usa o ambiente; o código fica num lugar só.

> Base técnica: motor do ArenaSport rodando em `PRODUCT_MODE=signage`, que esconde tudo que é de arena (quadras, placar, controles) e deixa só o essencial de sinalização: **Mídia, Playlists, TVs de divulgação, Usuários, Configuração**.

## Documentação (wiki)

Tudo em [**`docs/`**](docs/README.md). Comece por:

- [Deploy de um cliente](docs/deploy.md) — stack único no Coolify + R2, com as **regras de ouro** (https, subdomínio de **1 nível**, pasta R2 por cliente).
- [Ambiente Showroom](docs/showroom.md) — `showroom.pfstech.com.br`, a demo pronta pra apresentar a qualquer prospect.

## Como entra um cliente novo (resumo)

Um deploy no Coolify a partir deste repo, compose [`docker-compose.coolify.josepan.yml`](docker-compose.coolify.josepan.yml) (stack único: Postgres + api + admin + gateway + tv), com variáveis próprias: `BRAND_NAME`, `ESTABLISHMENT_*`, domínios `https://cliente…` e `https://tv-cliente…` (1 nível), e pasta R2 `MEDIA_FOLDER=<cliente>`. Passo a passo e armadilhas em [docs/deploy.md](docs/deploy.md). Peças de exemplo em [`deploy/demo/josepan/`](deploy/demo/josepan).

## Estrutura

```
apps/api       NestJS + Prisma + Socket.IO   (modo signage no bootstrap)
apps/admin     Painel Next.js                (menu/marca por PRODUCT_MODE/BRAND_NAME)
apps/tv        Cliente TV                     (?mode=display = vitrine em tela cheia)
packages/shared Tipos
docker-compose.coolify.josepan.yml  Stack ÚNICO de deploy por cliente (Coolify)
docker-compose.yml                  Postgres para desenvolvimento local
docs/                               Wiki do projeto
deploy/demo/josepan/                Peças e preview de exemplo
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
