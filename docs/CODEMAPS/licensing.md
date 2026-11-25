<!-- Generated: 2026-11-24 | Token estimate: ~400 -->

# Licenciamento (no produto)

PRD serviço paralelo: [../licenciamento.md](../licenciamento.md).  
Código: `apps/api/src/license/*`.

## Fluxo

1. Gerar chave: `node apps/api/scripts/make-license-key.js` (HMAC `LICENSE_SIGNING_SECRET`)
2. Cliente cola em Settings → Licença → `POST /api/license/activate`
3. Estado em `Establishment.licenseStatus` (+ plan, maxUnits, maxDevicesPerUnit, expiresAt)

## Enforcement

| Ponto | Efeito |
|-------|--------|
| `assertActive` | 403 em novos cadastros se blocked/expired/invalid |
| `assertCanCreateUnit` / devices | limites de plano |
| `buildState` | `licenseBlocked:true` + playlist vazia |

## O que ficou de fora (teste)

- `PATCH /api/license` e o bloco “Ajuste manual (suporte/teste)” da aba Licença foram removidos.
- Não existe mais o segredo público `dev-license-signing-secret`. Ativar chave exige `LICENSE_SIGNING_SECRET`.
- A linha já gravada em `Establishment` (plano, status, chave) não é apagada por este código.

## Lacunas

1. Poll/webhook de sincronização com o painel de licenças ainda não está neste repo (ver `docs/licenciamento.md`).
2. TV não trata `licenseBlocked` (só fica sem mídia).
3. Compose ainda não declara `LICENSE_SIGNING_SECRET` como obrigatória.
