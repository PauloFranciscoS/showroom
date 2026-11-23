# Deploy da instância JosePan (sinalização digital)

Ambiente **separado** da arena (`arena.pfstech.com.br`), no mesmo servidor/Coolify.
Modelo: **uma instância por cliente** — Postgres próprio + app próprio + domínios próprios.

| Resource | Compose | Função |
|----------|---------|--------|
| `josepan-db` | [`docker-compose.postgres.yml`](../docker-compose.postgres.yml) | PostgreSQL 16 (`POSTGRES_DB=josepan`), sem domínio público |
| `josepan-app` | [`docker-compose.josepan.yml`](../docker-compose.josepan.yml) | api + admin + gateway + tv (sem control/placar) |

Domínios (HTTP no proxy; Cloudflare Tunnel termina TLS):

| Domínio | Serviço |
|---------|---------|
| `josepan.pfstech.com.br` | gateway (painel + API + socket.io) |
| `tv-josepan.pfstech.com.br` | tv (TV da loja em `?mode=display`) |

## Ordem de deploy

### 1) Cloudflare Tunnel (no host)
Adicionar hostnames → `http://localhost:80`:
- `josepan.pfstech.com.br`
- `tv-josepan.pfstech.com.br`

### 2) Resource Postgres (`josepan-db`)
1. Coolify → Project ArenaSport (ou um novo) → **New Resource** → **Docker Compose**
2. Compose file: `/docker-compose.postgres.yml`
3. **Sem** domínio público
4. Env: `POSTGRES_PASSWORD` (gerar secret e guardar), `POSTGRES_DB=josepan`
5. Deploy → aguardar **Running** + healthcheck OK
6. Anotar o **hostname interno** do serviço `postgres`

### 3) Resource aplicação (`josepan-app`)
1. **New Resource** → **Docker Compose** (mesmo repo)
2. Compose file: `/docker-compose.josepan.yml`
3. Domínios: `gateway → http://josepan.pfstech.com.br`, `tv → http://tv-josepan.pfstech.com.br` (Redirect HTTP→HTTPS = Disabled)
4. Advanced: ligar à **rede do `josepan-db`**
5. Environment Variables: ver [`.env.josepan.example`](../.env.josepan.example). Obrigatórios: `POSTGRES_HOST`, `POSTGRES_PASSWORD` (= DB), `JWT_SECRET`, `JWT_REFRESH_SECRET`, `DATA_ENCRYPTION_KEY`, `ADMIN_PASSWORD`. Defaults de marca/vertical já vêm no compose (`PRODUCT_MODE=signage`, `BRAND_NAME=JosePan`).
6. Deploy **depois** do Postgres estar Running

## Checklist pós-deploy
1. `josepan-db` Running (Postgres healthy)
2. `josepan-app` Running (não em Restarting)
3. `https://josepan.pfstech.com.br/api/health` → 200
4. Login: `admin@josepan.local` / valor de `ADMIN_PASSWORD` → painel abre em **TVs divulgação** (sem menu de quadras)
5. Abrir `https://tv-josepan.pfstech.com.br/?mode=display` → mostra código de pareamento com a marca **JosePan**
6. No painel: TVs divulgação → parear a TV com o código → a playlist "Vitrine" aparece em tela cheia

## O que o `PRODUCT_MODE=signage` muda
- Bootstrap cria o estabelecimento **sem quadras/modalidades**; cria a playlist **"Vitrine"** (padrão) e a **"TV da Loja"** prontas.
- Painel esconde Operação, Agenda, Avaliações, Quadras e Modalidades. Fica: **Mídia, TVs divulgação, Usuários, Configuração**.
- Marca `JosePan` no login, topo do painel e na TV (título + tela de pareamento).

## Próximo cliente
Copiar `docker-compose.josepan.yml` → `docker-compose.<cliente>.yml`, trocar `josepan`/`JosePan` e os domínios; repetir os 3 passos com um `.env.<cliente>`.
