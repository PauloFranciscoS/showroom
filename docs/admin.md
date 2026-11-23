# Admin

Painel Next.js em `apps/admin`.

## Visual

Linguagem Forest: verde profundo, bone e âmbar. Tipografia Outfit. Sidebar com gradiente e grelha subtil; ícones SVG no menu; item ativo com realce verde e faixa âmbar. Topbar translúcida (sticky): grupo de ícones para menu móvel e colapsar sidebar (sem botão de texto «Ocultar menu»), chip do utilizador com inicial, convidado em destaque com indicador «live», sino de alertas e relógio. Conteúdo com fundo em camadas; painéis e KPIs com sombra suave. Abas de Configuração em `.erp-segment-tabs`. Textos curtos. Atalho: «Ir para o conteúdo».

Layout ERP: sidebar ocultável no desktop (ícone na topbar) ou drawer &lt; 960px; KPIs e tabelas densas.

**Feedback ao guardar:** toast fixo (canto inferior direito) via `useSaveFeedback()` no `AppShell` — sucesso ou erro após guardar (Vídeos, Configuração, quadra, TVs divulgação, etc.). Botões mostram estado «A guardar…» quando aplicável.

## Estrutura do menu

| Área | Rotas | Quem |
|------|-------|------|
| Principal | Operação, Agenda, Avaliações | admin + operator |
| Cadastros | Hub, Quadras, Modalidades, **Vídeos** (biblioteca + playlists), TVs divulgação, **Usuários** | operator vê cadastros; Usuários só admin |
| Configuração | `/settings` (Ambiente, Mídia, E-mail, Integrações, WhatsApp, Auditoria) | só owner/admin |

Página pública (sem login): `/feedback/[token]`.

Redirects: `/game-types` → `/cadastros/game-types`, `/media` → `/cadastros/media`, `/cadastros/playlists` → `/cadastros/media?tab=playlists`.

## Fluxos

1. Login (`admin@arenasport.local` / senha de `ADMIN_PASSWORD`); campos vazios no formulário. Em produção a API faz bootstrap (`ADMIN_PASSWORD`).
2. **Operação**: KPIs, filtros, lista de quadras, alertas TV. No detalhe da quadra, Layout da TV associa **um vídeo** ou **uma playlist** (vídeos enviados e YouTube).
3. **Cadastros → Quadras**: criar / editar / excluir; atalho para operar.
4. **Cadastros → Modalidades**: CRUD + **Sugerir regras com IA** (`POST /game-types/suggest-rules`; fallback heurístico sem API key).
5. **Cadastros → Vídeos**: abas **Biblioteca** (upload, importar URL, atualizar, excluir) e **Playlists** — cada playlist tem **faixa informativa** própria (rodapé na TV sem horário); **Usar como padrão**; «Nova playlist» / «Editar» — **Guardar** volta à lista + toast. Com horário ativo, faixa por quadra em Operação → Layout. Ficheiros em `{destino}/{slug}/midia/`.
6. **Cadastros → TVs divulgação**: editar nome; mensagem (uma linha por passagem na faixa); escolher **playlist**; excluir TV vinculada exige **senha de administrador**.
7. **Cadastros → Usuários**: criar/editar/remover (admin).
8. **Configuração** (abas, nesta ordem):
   - **Ambiente** — nome, logo (PNG/JPEG/WebP até 512 KB e 512×512 px; pasta `{destino}/{slug}/logo/`), fuso, horário comercial, auto-start, tolerância após o horário (min), antecedência na TV (min)
   - **Mídia** — local / rede (guest ou utilizador) / S3 / Cloudflare / Google Drive (Client ID/Secret + ligar/desligar/pasta + Testar). O teste marca o campo inválido a vermelho.
   - **E-mail** — SMTP
   - **Integrações** — API key da agenda
   - **WhatsApp** — OpenWA (QR no painel, textos lembrete/avaliação); Meta Cloud via env opcional
   - **Auditoria** — sempre última
9. **Agenda**: reservas; check-in; iniciar / pausar / no-show / cancelar / transferir.
10. **Menu lateral**: scrollável; ícone **colapsar/expandir** na topbar (desktop); ícone **menu** no telemóvel (drawer).
11. **Topbar**: sino (`GET /courts/pulse`) para alertas de TV; **hora + primeiro nome de quem reservou + quadra** agrupados junto ao relógio (não junto ao chip do operador).

## Perfis de acesso (RBAC)

| Área / ação | Administrador (`owner`/`admin`) | Usuário (`operator`) |
|-------------|---------------------------------|----------------------|
| Operação, Agenda (CRUD + start/pause/transfer/no-show) | sim | sim |
| Avaliações (leitura) | sim | sim |
| Cadastros: quadras / modalidades / vídeos / displays | sim | sim (sem delete destrutivo de TV vinculada / regenerate API key) |
| Usuários | sim | não |
| Configuração (ambiente, mídia, SMTP, API key, WhatsApp, auditoria) | sim | não |
| Delete destrutivo (mídia, TV vinculada com senha) | sim | não |

Labels de UI: «usuário» (não «utilizador»). Contas no **Postgres**.

## Performance (painel)

- `fetchMe` partilha `/auth/me` (cache 60s) entre AppShell e páginas
- Operação e detalhe de quadra: refresh ~20s só com a aba visível; quadra usa `GET /courts/:id?view=live` no poll
- Configuração: auditoria carrega só ao abrir a tab

## Variáveis

- `NEXT_PUBLIC_API_URL`
- `API_INTERNAL_URL` (runtime no Docker; proxy `/api/[...path]` → Nest)

O proxy do admin tipa `params` como `Promise` (contrato Next.js 15 App Router).

## Produção (Coolify + Cloudflare Tunnel)

Ver [README](../README.md) e [roadmap](./roadmap.md) para evolução por fases.

| Serviço | Host / path | Destino |
|---------|-------------|---------|
| gateway | https://arena.pfstech.com.br | nginx: `/socket.io` + `/api` → Nest, resto → admin |
| Admin | (via gateway) | Next.js |
| API REST | https://arena.pfstech.com.br/api | NestJS |
| WebSocket | https://arena.pfstech.com.br/socket.io | Socket.IO |
| TV | https://tv-arena.pfstech.com.br | nginx estático |
| Controle QR | https://control-arena.pfstech.com.br | nginx estático |
