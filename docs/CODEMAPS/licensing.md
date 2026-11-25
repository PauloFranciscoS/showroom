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

## Integração com a Central de Licenças (Implementado)

1. **Poll periódico de status (`LicenseSyncService`):**
   - Roda a cada X horas (`LICENSE_POLL_HOURS`, default 6h) se `LICENSE_API_URL` e `LICENSE_API_KEY` estiverem configurados.
   - Consulta `GET {central}/api/v1/licenses/:key/status` e atualiza `licenseStatus`, `licenseExpiresAt`, plano e limites.
   - Tolerante a falhas: se a central estiver fora ou sem rede, o status local é preservado (sem desativar o cliente por instabilidade de rede).

2. **Webhook receptor (`POST /api/license/webhook`):**
   - Permite corte/atualização imediata disparada pela central.
   - Protegido por assinatura HMAC-SHA256 (`x-license-signature`), janela temporal de 5 minutos contra replay (`x-license-timestamp`) e cache anti-replay.
   - Usa `LICENSE_WEBHOOK_SECRET` (com fallback para `LICENSE_SIGNING_SECRET`).

3. **UX da TV (`apps/tv`):**
   - Ao receber `licenseBlocked: true`, exibe card corporativo de atualização/manutenção do sistema (`#lobby-license-block`), evitando tela preta no estabelecimento do cliente.

4. **Banner no Painel Admin (`apps/admin`):**
   - Exibe banner de aviso em topo de página quando o status for diferente de `active`/`trial`, com link direto para a página de Configurações.
