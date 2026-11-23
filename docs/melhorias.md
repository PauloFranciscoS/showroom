# Melhorias — levantamento e achados de teste

Quadro vivo do ArenaSport: o que já foi entregue, o que ainda falta, e registo grosso modo do que for visto nos testes.

Complementa o [roadmap](./roadmap.md) (fases) e o [changelog](./changelog.md) (histórico detalhado). Checklist operacional: [`tasks/todo.md`](../tasks/todo.md).

---

## Concluído

Fases 0–2 do roadmap (`done`) + **Fase 2.1** (auto-start, RBAC, GDrive OAuth, auditoria completa).

### Core placar

- Autenticação JWT (login / `me`)
- Quadras, sessões, partidas e motor de pontuação partilhado
- Controlos QR A/B com take-over (`claimEpoch`)
- TV de quadra (pareamento, layout, ticker, alerta aos 10 min do fim)

### Admin ERP

- **Principal**: Operação, Agenda, Avaliações
- **Cadastros**: hub, quadras (CRUD), modalidades (CRUD + sugestão IA), mídia (upload / URL / update), TVs divulgação, usuários
- **Configuração**: fuso e horário comercial, auto-start, SMTP detalhado, API key, storage de mídia (incl. Google Drive OAuth), auditoria com filtro

### Agenda / Booking

- CRUD de reservas; telefone obrigatório; e-mail opcional
- Lista do dia selecionado + próximos 7 dias
- Check-in, iniciar horário, pausar/retomar, não compareceu, cancelar, transferir
- Auto-start quando chega `startsAt` (`autoStartSessions`, default ligado)
- Integração externa `POST /integrations/bookings` com `X-Api-Key`

### Hub do estabelecimento

- TVs de divulgação (`DisplayScreen`) com playlist
- Outbox de notificações (e-mail SMTP + WhatsApp Cloud API; modo log sem credenciais)
- Lembrete ~24h antes da reserva (respeita horário comercial)
- Avaliação pós-horário (token público + lista no admin)

### RBAC e auditoria

- Administrador vs Usuário na API (`RolesGuard`) e UI
- `AuditLog` em users, bookings, sessões e cadastros

### Documentação

- architecture, domain, api, admin, database, tv-client, changelog, roadmap, melhorias

---

## Pendente / gaps conhecidos

### Deploy

- Redeploy Coolify após push (manual ou webhook) — fora do código
- Fase 3: migração `whatsappConfig`; env `OPENWA_API_KEY` (ler de `openwa` container); opcional `GDRIVE_*`

### Fase 3 (`in_progress`)

- Config abas + mídia endurecida + OpenWA — código entregue; falta smoke em produção

### Produto futuro (`deferred`)

- [ ] Calendários externos nativos (ex.: Google Calendar)
- [ ] CRM de clientes (nomes no agendamento)
- [ ] PIX / pagamentos
- [ ] Webhooks outbound avançados
- [ ] App nativo

---

## Achados de teste (preencher)

Use esta tabela durante os testes. Prioridade sugerida: `alta` · `média` · `baixa`.

| Data | Área | O que vi | Melhoria sugerida | Prioridade |
|------|------|----------|-------------------|------------|
| 2026-10-07 | Admin | Site sentido lento / pouco otimizado | Polling 8–10s + `/auth/me` duplicado + payloads pesados — mitigado (20s, cache me, list leve, `view=live`) | alta |
| 2026-10-07 | Dashboard | Menu cortava Configuração; falta branding/playlists/CF | Sidebar scrollável; nome/logo/favicon; Cloudflare path; CRUD playlists + YouTube | alta |
| 2026-10-07 | Controlo | QR permanente; 2.º take-over imediato; reset errado | Liberação Liberar/Recusar; QR some; +/− cancela reset | alta |
| 2026-10-07 | Config | Drive sem GDRIVE_*; SMTP misturado; API key em Ambiente | Abas + Client ID na UI; E-mail/Integrações/WhatsApp | alta |

### Notas brutas

Cole aqui observações sem estrutura (bugs, UX, ideias). Depois pode promover linhas para a tabela acima.

```
(ex.: na agenda, ao criar reserva…)



```

---

## Como usar este ficheiro

1. Nos testes, anote em **Notas brutas** ou na tabela **Achados de teste**.
2. Quando uma melhoria for priorizada, abra item em [`tasks/todo.md`](../tasks/todo.md) ou nova fase no [roadmap](./roadmap.md).
3. Ao entregar código, atualize o [changelog](./changelog.md) e marque/risque o gap em **Pendente** se deixar de aplicar.
