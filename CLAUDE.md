# Projeto Sinalização (produto: GradeVivo)

Contexto para novas conversas. Produto de **sinalização digital para lojas**
(padarias, farmácias, comércio): TVs de divulgação que exibem promoções/avisos,
geridas por um painel simples. Mídia no **Cloudflare R2**, pasta por cliente.
Modelo: **um repositório, um deploy por cliente** no Coolify.

Base técnica: é o motor do **ArenaSport** rodando em `PRODUCT_MODE=signage`, que
esconde tudo de arena (quadras, placar, controles, agenda) e deixa só: **Mídia,
Playlists, TVs de divulgação, Usuários, Configuração**.

## Repositório
- GitHub: `PauloFranciscoS/showroom` (privado), branch `main`.
- Local: `C:\Users\Paulo.Santos\Documents\GitHub\sinalizacao` (pasta ainda não renomeada; renomear manualmente quando conveniente).
- Deriva do ArenaSport (`C:\Users\...\ArenaSport`); nomes de pacote ainda são `@arenasport/*`.

## Estrutura
```
apps/api        NestJS + Prisma + Socket.IO. Bootstrap signage em scripts/ensure-admin-password.js
apps/admin      Painel Next.js. Marca/menu por lib/brand.ts (NEXT_PUBLIC_BRAND_NAME / PRODUCT_MODE)
apps/tv         Cliente TV (?mode=display = vitrine em tela cheia). Marca via VITE_BRAND_NAME
apps/control    (não usado em signage)
packages/shared Tipos
brand/          Identidade GradeVivo (logo, favicon, guia)
docs/           Wiki do projeto (começar por docs/README.md e docs/deploy.md)
docs/CODEMAPS/  Mapa enxuto do código — atualizar na mesma mudança estrutural
docker-compose.coolify.josepan.yml   Stack ÚNICO de deploy por cliente (Postgres + api + admin + gateway + tv)
docker-compose.yml                   Postgres para dev local
```

## Navegação rápida (agentes)
- **Mapa do código**: `docs/CODEMAPS/INDEX.md`
- **Produto signage**: `docs/signage.md` · **Deploy**: `docs/deploy.md`
- Menu signage: Dashboard, Mídias, Playlists, Telas, Agendamentos · Cadastros (Unidades,
  Usuários) · Configuração · botão Licenciamento no pé da sidebar

## Como funciona o modo signage
- `PRODUCT_MODE=signage` (API + build args do admin/tv). No boot, cria o estabelecimento
  **sem quadras**, já com a playlist **Vitrine** (padrão) e a **TV da Loja**.
- Duas marcas convivem: **GradeVivo** é a marca do **produto** (fixa no código —
  `PRODUCT_NAME` em `apps/admin/lib/brand.ts`, assina a sidebar, o login e o rodapé);
  `BRAND_NAME` é a marca do **cliente/loja**, por instância (título da aba, login,
  nome do estabelecimento). Se o cliente sobe logo próprio, ele assume o cabeçalho e
  o GradeVivo passa a assinar só o pé.
- Mídia: `MEDIA_PROVIDER=cloudflare` + pasta `MEDIA_FOLDER=<cliente>`. A config de R2 fica
  na `Establishment.mediaConfig` (configurável no painel → Configuração → Mídia). A TV carrega
  a mídia via **`/api/media/playback/:id`** (proxy server-side), então **não precisa de URL
  pública do R2** — funciona mesmo sem `publicBaseUrl`.

## Deploy (Coolify)
- Coolify: `https://painel.pfstech.com.br` (API v4). Fonte Git = **GitHub App "pfstech"**.
- Compose único `docker-compose.coolify.josepan.yml` (1 recurso = Postgres + apps).
- **Regras de ouro** (já custaram bugs — ver `docs/deploy.md`):
  1. Subdomínio de **1 nível** (`cliente.pfstech.com.br`, `tv-cliente.pfstech.com.br`).
     Nunca 2 níveis (`tv.cliente…`) — o SSL Universal do Cloudflare não cobre (`ERR_SSL_VERSION_OR_CIPHER_MISMATCH`).
  2. Domínios em **`https://`** no Coolify (o Cloudflare conecta na origem por 443; `http` dá 503).
  3. DNS **proxied** (laranja) para cada host.
  4. Domínios por serviço: `gateway` = host do painel, `tv` = host da TV, `api` = vazio.
  5. `VITE_API_URL` da TV = host do gateway; `CORS_ORIGIN` inclui o host da TV.

## Ambiente vivo: Showroom (demo para apresentar a prospects)
- Painel: `https://showroom.pfstech.com.br` · TV: `https://tv-showroom.pfstech.com.br/?mode=display`
- Recurso Coolify: `showroom-app` (projeto "Josepan"). Marca `Showroom`, pasta R2 `showroom`.
- Login: `admin@showroom.local` (senha = `ADMIN_PASSWORD` no Coolify — **trocar após usar**).
- Já tem a playlist **Vitrine** com 4 peças de demonstração (padaria, exemplo) e a TV pareada.
- Para personalizar por prospect: trocar `BRAND_NAME` (build arg → Rebuild) e as mídias no painel.

## Pendências / próximos passos conhecidos
- 🔐 Rotacionar o token da API do Coolify e trocar a senha do admin.
- (Opcional) Definir `publicBaseUrl` do R2 (`https://pub-….r2.dev`) se quiser servir mídia direto, sem o proxy.
- Trocar o conteúdo de demonstração (padaria) por artes neutras/reais conforme o cliente.
- Quando fechar um cliente: deploy próprio dele seguindo `docs/deploy.md` (domínios e pasta R2 do cliente).

## Notas para edições futuras
- Segredos ficam só nas variáveis do Coolify, nunca no código/repo.
- Build args (`NEXT_PUBLIC_*`, `VITE_*`, `BRAND_NAME`, `PRODUCT_MODE`) exigem **Rebuild** no Coolify após mudar.
- `ESTABLISHMENT_SLUG` troca o estabelecimento no bootstrap (cria um novo; o antigo fica órfão).
- Documentação viva em `docs/` e `docs/CODEMAPS/`; toda mudança relevante deve atualizar a página correspondente.
