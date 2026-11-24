# Sinalização (Digital Signage)

Como o produto funciona em `PRODUCT_MODE=signage`, já orientado a **mídia indoor** (não a
gestão de quadras). O motor é o mesmo do ArenaSport; signage esconde o que é de arena
(quadras, placar, agenda, controles) e acrescenta os conceitos abaixo.

## Conceitos

- **Establishment** — a conta do cliente (um deploy por cliente). Guarda a licença/plano.
- **Unidade (`Unit`)** — um **local/filial** do cliente (ex.: "Loja Centro"). É onde as TVs ficam.
  Campos: `name`, `address?`, `notes?`. Pertence ao Establishment.
- **Dispositivo (`DisplayScreen`)** — a TV de divulgação. Vincula-se a uma Unidade por
  `unitId` (opcional). Pareia por código de 4 letras.
- **Playlist** — lista reutilizável de itens (vídeo, URL, YouTube/live).
- **Agendamento de conteúdo (`ContentSchedule`)** — programa **qual playlist uma Unidade exibe**
  em cada horário/dia.

> A entidade `Court` (quadra) continua no esquema para a vertical arena, mas em signage **não é
> criada nem exibida**. "Unidade" é um modelo próprio — não é uma quadra renomeada.

## Menu (signage)

Dashboard · Agendamento · Cadastros (Unidades · Mídia/Playlists · TVs de divulgação · Usuários) ·
Configuração. O logo/emblema (menu e cabeçalho) leva ao **Dashboard**.

## Dashboard — status das TVs

Três indicadores, derivados do heartbeat (cada TV bate ~15 s) e da versão de conteúdo:

| Card | Como é derivado |
|------|-----------------|
| **TVs Ativas** | Heartbeat recente (≤ 90 s) **e** em sincronia (`syncedVersion == contentVersion`). |
| **TVs Offline** | Sem heartbeat recente (`lastSeenAt` nulo ou > 90 s). |
| **TVs Desincronizadas** | Heartbeat recente, mas ainda **não aplicou a última mudança de conteúdo** (`syncedVersion < contentVersion`). |

Como funciona a sincronização:
- `contentVersion` do dispositivo incrementa quando o seu conteúdo efetivo muda (playlist própria,
  faixa, vínculo de unidade, ou um agendamento da sua unidade).
- Quando o servidor entrega o estado à TV (`auth`/`heartbeat`/pareamento), `syncedVersion` passa a
  igualar `contentVersion` — ou seja, a TV ficou em dia.
- Entre a mudança e o próximo heartbeat (≤ ~15 s) a TV aparece como **Desincronizada**.

## Conteúdo efetivo de uma TV (ordem de resolução)

1. **Agendamento ativo** da unidade da TV neste instante (dia da semana + janela de horário, no fuso
   do estabelecimento; maior `priority` vence).
2. **Playlist própria** do dispositivo (`playlistId`).
3. **Playlist padrão** do estabelecimento (`defaultPlaylistId`).
4. Lista legada de mídias (JSON).

Janela de horário em minutos desde a meia-noite; vazia = dia todo; janela que cruza a meia-noite
(ex.: 22:00→06:00) é suportada. `weekdays` vazio = todos os dias (0=Dom … 6=Sáb).

## Licença / plano

Os limites ficam no próprio Establishment (um deploy por cliente):

- `licensePlan` (ex.: `standard`), `maxUnits` (default **2**), `maxDevicesPerUnit` (default **5**).

Travas (bloqueiam no backend, com aviso na UI):
- **Unidades**: criar unidade acima de `maxUnits` → 403.
- **Dispositivos por unidade**: vincular TV a uma unidade acima de `maxDevicesPerUnit` → 403.

Endpoints: `GET /api/license` (plano + uso: unidades e dispositivos por unidade) e
`PATCH /api/license` (só `owner`, para ajustar plano/limites ao fechar/upgradar um cliente).

Defaults de plano vêm da migration; para mudar um cliente, ajuste via `PATCH /license` (owner).

## API (signage)

| Recurso | Endpoints |
|---------|-----------|
| Unidades | `GET/POST /units`, `GET/PATCH/DELETE /units/:id` (delete: owner/admin) |
| Agendamento | `GET/POST /schedules`, `PATCH/DELETE /schedules/:id` |
| Licença | `GET /license`, `PATCH /license` (owner) |
| Status das TVs | `GET /displays/status` |
| TVs | `POST /displays` e `PATCH /displays/:id` aceitam `unitId` |

## Bootstrap (boot em signage)

`scripts/ensure-admin-password.js` cria, idempotente: estabelecimento, admin, playlist **Vitrine**
(padrão), uma **Unidade** padrão e a **TV da Loja** já vinculada a essa unidade.

## Migration

`20261124120000_signage_units_schedules_license`: tabelas `Unit` e `ContentSchedule`,
colunas `DisplayScreen.unitId/contentVersion/syncedVersion` e
`Establishment.licensePlan/maxUnits/maxDevicesPerUnit`. Aditiva — segura em bases existentes.
