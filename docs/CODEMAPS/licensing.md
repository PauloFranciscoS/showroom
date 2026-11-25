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

## Lacunas (P0)

1. Bootstrap cria admin como **`owner`**; `PATCH /api/license` é `@Roles('owner')` → cliente pode se desbloquear
2. Sem `LICENSE_SIGNING_SECRET` → fallback `dev-license-signing-secret` no repo; compose **não** exige a var
3. TV não trata `licenseBlocked` (só fica sem mídia)
4. Serviço central de cobrança ainda não existe
