# Roadmap — evolução ERP

Acompanhamento do que está **planeado**, **em desenvolvimento** e **concluído**.  
Complementa a documentação viva em [README.md](./README.md); o histórico detalhado fica no [changelog](./changelog.md).

**Estados:** `planned` · `in_progress` · `done` · `deferred`

Checklist operacional da fase em curso: [`tasks/todo.md`](../tasks/todo.md).

---

## Visão

Tornar o ArenaSport a ferramenta principal do estabelecimento: operação de quadras, cadastros, agenda, TVs (jogo + divulgação), notificações e avaliações.

Documentação de referência já existente (não duplicar aqui):

| Tema | Documento |
|------|-----------|
| Stack e fluxos | [architecture.md](./architecture.md) |
| Entidades e regras | [domain.md](./domain.md) |
| REST / WebSocket | [api.md](./api.md) |
| Painel admin | [admin.md](./admin.md) |
| Schema Prisma | [database.md](./database.md) |
| Cliente TV | [tv-client.md](./tv-client.md) |

---

## Fase 0 — Tracking e documentação de acompanhamento

| Campo | Valor |
|-------|--------|
| Estado | `done` |
| Fecho | 2026-10-06 |
| Changelog | [2026-10-06 — Roadmap ERP](./changelog.md) |

- Índice `docs/README.md` aponta para este roadmap
- `tasks/todo.md` com checklist da Fase 1
- Critério: cada fase só fecha com código + docs relevantes + changelog + estado aqui

---

## Fase 1 — Fundação operacional

| Campo | Valor |
|-------|--------|
| Estado | `done` |
| Início | 2026-10-06 |
| Fecho | 2026-10-06 |
| Changelog | [2026-10-06 — Fase 1](./changelog.md) |

### Âmbito

1. Reorganizar admin: Principal (Operação, Agenda) · Cadastros (hub: Quadras, Tipos de jogo, Mídia) · Administração (Utilizadores)
2. Modelo **Booking** (agenda interna) ≠ CourtSession; API CRUD + `start-session` + `POST /integrations/bookings` (`apiKey`)
3. Take-over de controlos A/B (`claimEpoch`) — máx. 1 pad ativo por lado
4. Alerta na TV aos 10 minutos do fim do horário (overlay temporário)

### Docs a atualizar ao fechar

- [domain.md](./domain.md), [api.md](./api.md), [admin.md](./admin.md), [database.md](./database.md), [tv-client.md](./tv-client.md), [changelog.md](./changelog.md), este ficheiro → `done`

---

## Fase 2 — Hub do estabelecimento

| Campo | Valor |
|-------|--------|
| Estado | `done` |
| Início | 2026-10-06 |
| Fecho | 2026-10-06 |
| Depende de | Fase 1 `done` (satisfeita) |
| Changelog | [2026-10-06 — Fase 2](./changelog.md) |

### Âmbito

1. **TV de divulgação** (`DisplayScreen`) sem vínculo a quadra — playlist/propaganda
2. Motor de **notificações** (outbox + horário comercial + e-mail SMTP + WhatsApp Cloud API)
3. Lembrete WhatsApp **24h** antes da reserva (respeita horário de funcionamento)
4. **Avaliação** pós-horário (ambiente + sistema) + lista no admin

### Docs a atualizar ao fechar

- Mesmos documentos acima, com secções novas; changelog “Fase 2”; este ficheiro → `done`

---

## Fase 2.1 — Operação avançada (auto-start, RBAC, GDrive, audit)

| Campo | Valor |
|-------|--------|
| Estado | `done` |
| Fecho | 2026-10-07 |
| Depende de | Fase 2 `done` |
| Changelog | [2026-10-07 — Fase 2.1](./changelog.md) |

### Âmbito

1. Auto-start de sessão a partir da reserva (`autoStartSessions`) + pausa / no-show / transferência na Agenda
2. RBAC Administrador vs Usuário na API e UI
3. Google Drive OAuth + upload multipart
4. Auditoria em users, bookings e sessões (+ filtro `entityType`)

### Docs

- domain, api, admin, database, changelog, melhorias, este ficheiro → `done`

---

## Fase 3 — Configuração, mídia e WhatsApp (OpenWA)

| Campo | Valor |
|-------|--------|
| Estado | `in_progress` |
| Início | 2026-10-07 |
| Validação | Smoke parcial em produção (2026-11-25): `showroom-app` saudável, `/api/health` 200 e webhook responde 400 a payload vazio; Drive OAuth e OpenWA ainda precisam de teste funcional com credenciais/sidecar reais. |
| Depende de | Fase 2.1 `done` |

### Âmbito (código)

1. Configuração em abas: Ambiente · Mídia · E-mail · Integrações · WhatsApp · Auditoria
2. Mídia: Drive com Client ID/Secret na UI ou env; ligar/desligar/pasta; rede guest/credenciais; `POST /media/test-connection`
3. WhatsApp via sidecar OpenWA (QR no admin, lembrete + avaliação pós-jogo)

### Fora desta fatia (só planeamento)

| Item | Estado |
|------|--------|
| Calendário externo | `deferred` |
| CRM de clientes (nomes no agendamento) | `deferred` |
| Pagamentos / PIX | `deferred` |
| Webhooks outbound avançados | `deferred` |
| App nativo | `deferred` |

### Docs ao fechar

- admin, api, domain, database, architecture, melhorias, changelog, este ficheiro → `done`

---

## Fases 3.1 – 11 — Endurecimento e escopo completo

| Campo | Valor |
|-------|--------|
| Estado | `planned` |
| Plano | [plano-de-acao.md](./plano-de-acao.md) (análise de 2026-11-18) |

| Fase | Tema | Estado |
|------|------|--------|
| 3.1 | Fechar Fase 3 (smoke produção) | `planned` |
| 4 | Segurança P0/P1 | `done` (2026-11-18, branch `fase-4/seguranca`) |
| 5 | Integridade, concorrência, testes e CI | `done` (2026-11-18, branch `fase-5/integridade`) |
| 6 | Operação: backup, observabilidade, retenção | `done` (2026-11-18, branch `fase-6/operacao`) |
| 7 | Refatoração estrutural | `done` (2026-11-18, branch `fase-7/refatoracao`) |
| 8 | Multi-tenant + CRM de clientes | `planned` |
| 9 | Pagamentos / PIX | `planned` |
| 10 | Calendário externo + webhooks outbound | `planned` |
| 11 | Canal do cliente (reserva pública / PWA) | `planned` |

---

## Como atualizar este ficheiro

1. Ao **iniciar** uma fase: `Estado` → `in_progress` e data de início  
2. Ao **fechar**: `Estado` → `done`, data de fecho, link da entrada no changelog  
3. Não marcar `done` sem docs da fase atualizados  
