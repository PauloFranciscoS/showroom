# Deploy de um cliente (Coolify + Cloudflare R2)

Modelo: **um deploy por cliente** a partir deste repo. Cada cliente é um recurso
no Coolify com domínios, banco e pasta R2 próprios. Este guia reflete o que
funcionou no ambiente **showroom** — siga na ordem.

## Visão geral

- **1 recurso** (stack único): compose [`docker-compose.coolify.josepan.yml`](../docker-compose.coolify.josepan.yml) = Postgres + api + admin + gateway + tv. Sem rede entre recursos.
- **Fonte Git**: repo privado conectado ao Coolify via **GitHub App**.
- **Domínios**: `https://<cliente>.pfstech.com.br` (painel) e `https://tv-<cliente>.pfstech.com.br` (TV).
- **Mídia**: Cloudflare R2, pasta `<cliente>`.

## Regras de ouro (não repita os erros)

1. **Subdomínio de 1 nível.** Use `cliente.pfstech.com.br` e `tv-cliente.pfstech.com.br`. **Nunca** `tv.cliente.pfstech.com.br` (2 níveis) — o SSL Universal do Cloudflare só cobre `*.pfstech.com.br` (1 nível); 2 níveis dá `ERR_SSL_VERSION_OR_CIPHER_MISMATCH`.
2. **Domínio em `https://`** no Coolify. O Cloudflare conecta na origem pela porta **443**; com `http://` não há rota no 443 → **503**.
3. **DNS proxied (laranja)** no Cloudflare, apontando para o servidor do Coolify.
4. **A TV fala com a API pelo host do gateway** (`VITE_API_URL = https://<cliente>.pfstech.com.br`), e o `CORS_ORIGIN` precisa incluir o host da TV.

## Passo a passo

### 1. Repo e fonte
Repo privado no GitHub (ex.: `PauloFranciscoS/showroom`) com acesso dado ao **GitHub App** do Coolify.

### 2. DNS (Cloudflare)
Crie os dois registros **proxied**, 1 nível cada:
- `cliente.pfstech.com.br`
- `tv-cliente.pfstech.com.br`

### 3. Recurso no Coolify
- Projeto do cliente → **New Resource → Docker Compose** (Private, via GitHub App).
- Compose file: `/docker-compose.coolify.josepan.yml`.
- **Domains** (Settings do recurso), por serviço, em **https** e 1 nível:
  - `gateway` → `https://cliente.pfstech.com.br`
  - `tv` → `https://tv-cliente.pfstech.com.br`
  - `api` → (vazio; a API é interna, via gateway)
- **Force HTTPS**: pode deixar desligado (o Cloudflare já faz TLS). O importante é o domínio estar em `https://`.

> Na API do Coolify, `docker_compose_domains` é um **array** `[{name, domain}]`; confira depois com um GET que o mapeamento ficou certo (gateway/tv/api) — ele já trocou de serviço por engano uma vez.

### 4. Variáveis (Environment)
Secrets (gere novos): `POSTGRES_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `DATA_ENCRYPTION_KEY`, `ADMIN_PASSWORD`.

Config:
- `PRODUCT_MODE=signage`
- `BRAND_NAME=<Marca>` · `ESTABLISHMENT_NAME=<Nome>` · `ESTABLISHMENT_SLUG=<slug>`
- `POSTGRES_DB=<slug>`
- `NEXT_PUBLIC_API_URL`, `VITE_API_URL`, `VITE_WS_URL`, `ADMIN_PUBLIC_URL` = `https://cliente.pfstech.com.br`
- `CORS_ORIGIN=https://cliente.pfstech.com.br,https://tv-cliente.pfstech.com.br`

> As `NEXT_PUBLIC_*` e `VITE_*` são **build args** — ao mudá-las, faça **Rebuild** (não só restart).

### 5. Mídia no Cloudflare R2 (pasta do cliente)
Pasta própria no bucket compartilhado, separada do Sport. Duas formas:
- **No painel** (recomendado): Configuração → Mídia → Cloudflare → bucket, Account ID, Access Key/Secret, `publicBaseUrl` (`https://pub-….r2.dev`) e **pasta = `<cliente>`**.
- **Por env** (mapeia no 1º boot): `MEDIA_PROVIDER=cloudflare`, `MEDIA_FOLDER=<cliente>`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BASE_URL`. O segredo é cifrado no arranque (SecretsMigrationService). Sem os `R2_*`, a mídia fica em disco até configurar no painel.

### 6. Deploy e verificação
Deploy e aguarde `running:healthy`. Depois confirme (SNI correto, direto na origem):
```bash
curl -sk --resolve cliente.pfstech.com.br:443:<IP> https://cliente.pfstech.com.br/api/health   # 200 {"ok":true,...}
curl -sk --resolve tv-cliente.pfstech.com.br:443:<IP> https://tv-cliente.pfstech.com.br/        # 200
```
No navegador: `https://cliente.pfstech.com.br` (painel) e `https://tv-cliente.pfstech.com.br/?mode=display` (TV).

## Persistência de Pareamento, Licença e Atualizações
- O stack no Coolify (`docker-compose.coolify.josepan.yml`) utiliza volume nomeado persistente (`josepan_pg:/var/lib/postgresql/data`) para o banco Postgres. Isso garante que os tokens de pareamento das TVs (`DisplayScreen.deviceToken`) e a **licença ativa do estabelecimento** (`licenseKey`, `licenseStatus`, `licenseExpiresAt`, `licensedTo`) sejam rigorosamente preservados em qualquer atualização (*rebuild* ou *restart*).
- Os scripts de inicialização da API (`ensure-admin-password.js`) e migrações são idempotentes e nunca sobrescrevem ou invalidam o estado de licenciamento do cliente.

## Reprodução do YouTube (Com Áudio e Sem Anúncios)
- O player de mídia da TV (`apps/tv`) foi otimizado para reproduzir vídeos do YouTube em playlists automaticamente e com som (`muted: false`, `autoplay=1`).
- Parâmetros anti-comerciais estritos (`rel=0`, `modestbranding=1`, `iv_load_policy=3`, `controls=0`, `disablekb=1`, `fs=0`) garantem exibição limpa, sem anúncios de terceiros ou distrações comerciais, ideal para vitrines de lojas.

## Conteúdo (no painel)
1. **Mídia** → enviar as peças (vão para a pasta R2 do cliente).
2. **TVs divulgação** → playlist **Vitrine** → adicionar as peças + duração.
3. Parear a **TV da Loja** com o código que aparece na TV.

## Troubleshooting

| Sintoma | Causa provável | Correção |
|---------|----------------|----------|
| **503** (página do Coolify) | Host sem rota, ou domínio em `http` (sem 443) | Domínio em `https://`, 1 nível, e redeploy |
| **ERR_SSL_VERSION_OR_CIPHER_MISMATCH** | Subdomínio de 2 níveis (`tv.cliente…`) | Use 1 nível (`tv-cliente…`) |
| Painel abre mas login cai | API cross-origin | O painel usa mesma-origem (`/api`); garanta que gateway serve o host acessado |
| TV abre mas não roda vitrine | `VITE_API_URL`/CORS errados, ou TV não pareada | `VITE_API_URL` = host do gateway; CORS com o host da TV; parear no painel |
| Mídia não aparece na TV | R2 sem `publicBaseUrl` | Preencher a URL pública `https://pub-….r2.dev` |
