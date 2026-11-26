# Licenciamento (PRD do serviço paralelo + integração)

Controle de licenças e **bloqueio por inadimplência** do produto de sinalização (GradeVivo).
Dividido em duas frentes, como pedido:

1. **Sistema principal** (este repo) — o cliente insere/ativa a **chave de licença** nas
   Configurações; o sistema reflete o estado da conta e aplica os limites e o bloqueio.
2. **Painel/API de licenças** (projeto paralelo, repo próprio) — emite chaves, define planos e
   limites, monitora uso e **bloqueia o cliente por falta de pagamento**.

> Status: a frente 1 já está implementada (ver [Integração — o que já existe](#integração--o-que-já-existe)).
> Este documento é o PRD + arquitetura da frente 2 e do contrato entre as duas.

## 1. Objetivo

- Vender o produto por **assinatura**, com planos (ex.: Standard = 2 unidades, 5 dispositivos/unidade).
- **Cortar o acesso** (painel e reprodução nas TVs) quando o cliente fica inadimplente, sem precisar
  entrar em cada deploy manualmente.
- Permitir **upgrade/downgrade** de plano (muda limites) e **validade** (expiração) de forma central.

## 2. Arquitetura (visão geral)

```
┌─────────────────────────────┐        chave assinada (ativação)        ┌──────────────────────────────┐
│  Painel de Licenças (novo)  │ ─────────────────────────────────────▶ │   Sistema principal (deploy   │
│  licencas.pfstech.com.br    │                                         │   por cliente — este repo)    │
│                             │ ◀───  heartbeat/poll de status  ─────── │                              │
│  - clientes, planos         │   GET /v1/licenses/:key/status          │  LicenseService:             │
│  - emissão de chaves        │ ─────  webhook de bloqueio  ──────────▶ │  - valida chave (offline)    │
│  - faturas / pagamento      │   POST {principal}/api/license/webhook   │  - guarda status/limites     │
│  - uso por cliente          │                                         │  - bloqueia painel + TVs     │
└─────────────────────────────┘                                         └──────────────────────────────┘
```

Dois canais, propositalmente redundantes:

- **Ativação (offline):** a chave é **assinada** (HMAC) e carrega plano, limites e validade. O sistema
  principal verifica a assinatura **sem rede** — funciona mesmo que o painel de licenças esteja fora do ar.
- **Revogação/estado (online):** inadimplência é um evento que acontece **depois** da ativação, então
  precisa de um canal vivo. Duas formas (implementar as duas, com o poll como base e o webhook como atalho):
  - **Poll** (pull): o sistema principal consulta o status a cada X horas e atualiza `licenseStatus`.
  - **Webhook** (push): o painel de licenças avisa o sistema principal na hora em que o status muda.

Por que não validar tudo online a cada reprodução? Porque a TV precisa funcionar com internet instável;
a assinatura offline garante operação, e o poll/webhook garante o corte quando precisa.

## 3. Formato da chave de licença

Compacta, autocontida e assinada (sem precisar de banco para validar o conteúdo):

```
<base64url(payload)>.<base64url(HMAC-SHA256(payload, SECRET))>
```

`payload` (JSON):

```json
{
  "plan": "standard",
  "maxUnits": 2,
  "maxDevicesPerUnit": 5,
  "expiresAt": "2027-01-31T00:00:00.000Z",   // null = sem expiração
  "licensedTo": "Padaria Exemplo",
  "issuedAt": "2026-11-24T16:00:00.000Z"
}
```

- Assinatura **HMAC-SHA256** com um segredo compartilhado `LICENSE_SIGNING_SECRET` (o painel de
  licenças assina; o sistema principal verifica com o mesmo segredo). Alternativa mais robusta a médio
  prazo: assinatura **assimétrica** (ex.: JWT Ed25519/RS256) — o painel guarda a chave **privada** e cada
  deploy só precisa da **pública**, evitando segredo compartilhado.
- Já implementado nos dois lados do contrato:
  - Validação: `LicenseService.verifyKey()` (`apps/api/src/license/license.service.ts`).
  - Geração (referência/teste): `apps/api/scripts/make-license-key.js`.

Gerar uma chave de teste:

```powershell
node apps/api/scripts/make-license-key.js --plan standard --units 2 --devices 5 --days 365 --to "Padaria Exemplo"
```

## 4. Modelo de dados — Painel de Licenças (proposto)

| Entidade | Campos principais | Observações |
|----------|-------------------|-------------|
| **Client** | id, name, slug, contactEmail, status (`active`/`blocked`/`cancelled`) | O cliente comercial. |
| **Plan** | id, name, maxUnits, maxDevicesPerUnit, priceMonthly, features | Catálogo de planos. |
| **License** | id, clientId, planId, key (assinada), status (`active`/`blocked`/`expired`/`revoked`), expiresAt, deploymentHost | Uma licença por deploy do cliente. |
| **Invoice** | id, clientId, period, amount, dueDate, paidAt, status (`open`/`paid`/`overdue`) | Base do bloqueio por inadimplência. |
| **UsageReport** | id, licenseId, units, devices, reportedAt | Uso que o deploy reporta (telemetria opcional). |
| **ApiKey** | id, name, hashedToken, scopes | Autentica o deploy ao consultar status / reportar uso. |
| **WebhookDelivery** | id, licenseId, event, status, attempts | Entregas de webhook ao deploy. |

Regra de negócio central: `Invoice.status = overdue` por N dias → `License.status = blocked` →
propaga ao deploy (poll/webhook) → bloqueio no sistema principal.

## 5. API do Painel de Licenças (proposta)

Autenticação do deploy via `Authorization: Bearer <ApiKey>` (uma por licença/cliente).

| Método | Rota | Descrição |
|--------|------|-----------|
| `POST` | `/v1/licenses` | (admin) Emite uma licença: gera a chave assinada para um cliente/plano. |
| `GET` | `/v1/licenses/:key/status` | **Poll** do deploy: retorna `{ status, plan, maxUnits, maxDevicesPerUnit, expiresAt }`. |
| `POST` | `/v1/licenses/:id/block` / `/unblock` | (admin ou automação de cobrança) muda o status. |
| `POST` | `/v1/usage` | Deploy reporta uso (`units`, `devices`) — monitoramento. |
| Webhook | `POST {deploy}/api/license/webhook` | Painel → deploy quando o status muda (assinado por HMAC). |

## 6. Contrato de integração com o sistema principal

### Já existe (frente 1)
- Campos em `Establishment`: `licenseKey`, `licenseStatus`, `licenseExpiresAt`, `licensedTo`,
  `licenseValidatedAt`, além de `licensePlan`, `maxUnits`, `maxDevicesPerUnit`.
- `LicenseService`: `verifyKey`, `activate`, `getLicense`, `status`, `assertActive`, `assertCanCreateUnit`,
  `assertCanAttachDevice`. Sem override manual (`updateLimits` / `PATCH` removidos).
- Endpoints: `GET /api/license`, `POST /api/license/activate`.
- Sem `LICENSE_SIGNING_SECRET` a ativação de chave nova falha. A licença já gravada no estabelecimento permanece.
- Enforcement: bloqueio ao **criar unidade/dispositivo** (`assertActive`) e no **playback** (`buildState`
  devolve `licenseBlocked:true` e lista vazia quando a conta não está ativa).
- UI: aba **Licença** nas Configurações (ver estado e ativar chave). Sem painel de simular bloqueio.

### Implementado (frente 2) — Nov/2026
1. ✅ **Job de sincronização de status (poll):** `LicenseSyncService` — roda a cada X horas
   (`LICENSE_POLL_HOURS`, default 6), consulta `GET {painel}/v1/licenses/:key/status` e grava
   `licenseStatus`/`licenseExpiresAt`. Sem rede ou erro → mantém o último estado (tolerância a falha).
2. ✅ **Endpoint de webhook:** `POST /api/license/webhook` com validação HMAC-SHA256
   (`x-license-signature` + `x-license-timestamp`), janela de 5 min contra replay.
3. ✅ **UX de bloqueio na TV (`apps/tv`):** card corporativo de atualização/manutenção do sistema
   em vez de tela preta. Exibido quando `licenseBlocked:true`.
4. ✅ **Banner global no painel** (`AppShell.tsx`) quando `status != active/trial`, com link para Configurações.

### Falta (lacunas restantes)
- Compose ainda não declara `LICENSE_WEBHOOK_SECRET` / `LICENSE_SIGNING_SECRET` como obrigatórias.

## 7. Segurança

- `LICENSE_SIGNING_SECRET` (ou par de chaves) **só** nas variáveis de ambiente (Coolify), nunca no repo.
- Webhooks assinados (HMAC) e com `timestamp`/nonce contra replay.
- `ApiKey` por deploy, com escopo mínimo (status + usage), revogável.
- O estado da conta não é editável pelo dono do deploy. Mudanças vêm da chave assinada ou do poll/webhook.

## 8. Estrutura inicial sugerida do repo paralelo

Stack alinhada ao resto (reaproveita conhecimento): **NestJS + Prisma + Postgres**, admin em Next.js.

```
licencas/                      (novo repo: ex. PauloFranciscoS/licencas)
  apps/api        NestJS: clients, plans, licenses, invoices, usage, webhooks
  apps/admin      Next.js: painel de gestão (clientes, planos, emitir chave, bloquear)
  packages/shared tipos (reutiliza o formato de chave/claims deste repo)
  prisma          Client, Plan, License, Invoice, UsageReport, ApiKey, WebhookDelivery
  docker-compose.coolify.yml   deploy único (Postgres + api + admin), igual ao padrão atual
```

Deploy no mesmo Coolify, subdomínio de 1 nível (`licencas.pfstech.com.br`), seguindo as regras de
[deploy.md](./deploy.md).

## 9. Fases

1. **Fase 1 (MVP):** emitir chaves (admin) + ativação no sistema principal + bloqueio manual. ✅ lado do
   sistema principal pronto; falta o painel emitir chaves (hoje via `make-license-key.js`).
2. **Fase 2:** poll de status + webhook + UX de bloqueio na TV e banner no painel.
3. **Fase 3:** faturas/pagamento (gateway) → `overdue` automático → bloqueio; relatórios de uso.
