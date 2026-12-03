# Wiki — Sinalização (produto: GradeVivo)

Sistema de **sinalização digital para lojas** (padarias, farmácias, comércio): TVs de divulgação exibindo promoções, cardápio e avisos, geridas por um painel simples. Mídia no **Cloudflare R2**, numa pasta por cliente. Modelo: **um repositório, um deploy por cliente** no Coolify.

> Base técnica: motor do ArenaSport em `PRODUCT_MODE=signage` (esconde quadras/placar/agenda). A marca do produto é **GradeVivo**. Menu: **Dashboard, Mídias, Playlists, Telas, Agendamentos**, Cadastros (Unidades, Usuários) e Configuração.

## Índice

| Página | O que cobre |
|--------|-------------|
| [Sinalização (Digital Signage)](signage.md) | Modelo do produto: **Unidades**, dispositivos, **agendamento de conteúdo**, status das TVs (ativas/offline/desincronizadas) e **licença/plano**. |
| [Licenciamento](licenciamento.md) | PRD + arquitetura do **painel/API de licenças** paralelo e o contrato com o sistema principal (chave assinada, bloqueio por inadimplência). |
| [Deploy de um cliente](deploy.md) | Passo a passo no Coolify + Cloudflare R2, com as **lições** (https, subdomínio de 1 nível, mapeamento de domínio por serviço). **Comece aqui.** |
| [Projeto Template e Multi-Instância](template-repo.md) | Estratégia de versionamento, higienização e duplicação para subir novos ambientes padronizados. |
| [Ambiente Showroom](showroom.md) | O ambiente de demonstração (`showroom.pfstech.com.br`) para apresentar a qualquer prospect. |
| [Arquitetura](architecture.md) | Apps (api/admin/tv/gateway), fluxo e componentes. |
| [CODEMAPS](CODEMAPS/INDEX.md) | Mapa enxuto do código (API, admin, TV, dados, licença, integrações). Atualizar a cada mudança estrutural. |
| [Operação](operacao.md) | Backup, saúde, logs, retenção. |
| [Painel (admin)](admin.md) · [API](api.md) · [Banco](database.md) · [TV](tv-client.md) | Referência de cada parte. |

## Como funciona (resumo)

- **Painel** (`apps/admin`, Next.js): o lojista gere unidades, mídias, playlists, agendamentos e TVs; o **Dashboard** mostra o status das TVs (ativas/offline/desincronizadas). Detalhes em [signage.md](signage.md).
- **TV** (`apps/tv`): abre em `/?mode=display`, pareia por código e roda a playlist em tela cheia (a "vitrine").
- **API** (`apps/api`, NestJS + Prisma): auth, mídia, playlists, unidades, agendamento, licença, realtime (Socket.IO). No boot, em modo signage, cria o estabelecimento sem quadras e já deixa uma playlist **Vitrine**, uma **Unidade** e uma **TV da Loja** vinculada.
- **Gateway** (nginx): entrada única — `/api` e `/socket.io` → API, resto → painel.
- **Postgres**: banco por cliente.
- **Mídia**: Cloudflare R2, pasta própria do cliente (ex.: `showroom/`, `josepan/`), separada das demais.

## Novo cliente, em 1 linha

Um deploy no Coolify a partir deste repo (compose `docker-compose.coolify.josepan.yml`), com variáveis próprias (marca, domínios de 1 nível em https, pasta R2). Ver [Deploy de um cliente](deploy.md).

## Convenções (lições já aprendidas)

- **Subdomínios de 1 nível** (`cliente.pfstech.com.br`, `tv-cliente.pfstech.com.br`). Nunca 2 níveis (`tv.cliente.…`) — o SSL Universal do Cloudflare não cobre e dá `ERR_SSL_VERSION_OR_CIPHER_MISMATCH`.
- **Domínios em `https://`** no Coolify (o Cloudflare conecta na origem por 443; `http://` dá 503).
- **DNS proxied (laranja)** no Cloudflare para cada host.
- **Pasta R2 = nome do cliente**, separada do Sport e dos outros.
- Segredos só em variáveis do Coolify, nunca no código.
