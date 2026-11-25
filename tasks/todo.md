# Tasks — acompanhamento

Espelho operacional do [roadmap](../docs/roadmap.md).

## Fase 0 — Tracking

- [x] Tracking + roadmap

## Fase 1 — Fundação operacional

Estado roadmap: `done`

- [x] Booking, Cadastros, Agenda, controlos, alerta 10 min, docs

## Fase 2 — Hub do estabelecimento

Estado roadmap: `done` (2026-10-06)

- [x] DisplayScreen + admin TVs divulgação + modo lobby na TV
- [x] NotificationOutbox + businessHours + worker + SMTP
- [x] Adapter WhatsApp + lembrete 24h
- [x] Feedback pós-horário + página pública + lista admin
- [x] Docs Fase 2 + changelog + roadmap → `done`

## Fase 2.1 — Operação avançada

Estado roadmap: `done` (2026-10-07)

- [x] Auto-start, RBAC, GDrive OAuth, auditoria

## Fase 3 — Configuração, mídia e WhatsApp

Estado roadmap: `in_progress` (2026-10-07; smoke parcial em 2026-11-25)

- [x] Abas Configuração: Ambiente | Mídia | E-mail | Integrações | WhatsApp | Auditoria
- [x] Mídia: Drive dual-cred, pasta, rede guest/credenciais, test-connection
- [x] OpenWA sidecar + whatsappConfig + proxy QR + adapter outbox
- [x] Smoke parcial em produção: `showroom-app` `running:healthy`, `/api/health` 200 e `POST /api/license/webhook` vazio retorna 400; o entrypoint executa `prisma migrate deploy` e aborta em erro.
- [ ] Validar Drive OAuth em produção com credenciais/autorização reais e fluxo de conexão/teste.
- [ ] Validar OpenWA com sidecar, `OPENWA_BASE_URL`/`OPENWA_API_KEY` e sessão QR. O compose padrão não inclui OpenWA; ausência dessas envs não comprova funcionamento.
- [ ] Fechar docs + roadmap → `done` após smoke tests completos.

### Planeamento (sem código nesta fase)

- [ ] Calendário externo
- [ ] CRM de clientes → nomes no agendamento
- [ ] PIX / pagamentos

## Próximas fases (planned)

Detalhe e critérios de aceite em [`docs/plano-de-acao.md`](../docs/plano-de-acao.md).

- [ ] Fase 3.1 — Fechar Fase 3 (smoke produção)
- [x] Fase 4 — Segurança P0/P1 (branch `fase-4/seguranca`) — falta rotacionar senha/segredos em produção
- [x] Fase 5 — Integridade/concorrência + testes + CI (branch `fase-5/integridade`)
- [x] Fase 6 — Backup, observabilidade, retenção, E2E (branch `fase-6/operacao`) — falta configurar R2 de backup + monitor externo no Coolify
- [x] Fase 7 — Refatoração estrutural, cookie HttpOnly, tempo real, arquivamento (branch `fase-7/refatoracao`)
- [ ] Fase 8 — Multi-tenant + CRM
- [ ] Fase 9 — PIX / pagamentos
- [ ] Fase 10 — Calendário externo + webhooks
- [ ] Fase 11 — Canal do cliente
