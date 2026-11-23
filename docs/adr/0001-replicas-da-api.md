# ADR 0001 — Uma réplica da API (por agora)

- **Estado:** aceite (2026-11-18)
- **Contexto da decisão:** item I4 do [plano de ação](../plano-de-acao.md)

## Contexto

A API NestJS concentra REST, Socket.IO (TVs e admin) e os workers periódicos (outbox, auto-start, expiração de sessões, retenção). Hoje roda **uma** instância no Coolify, atrás do gateway nginx.

Depois das Fases 4–6, o que já é seguro com várias réplicas:

| Peça | Situação |
|------|----------|
| Workers periódicos | ✅ lease em `WorkerLease` — só uma réplica executa cada tick |
| Outbox | ✅ claim `FOR UPDATE SKIP LOCKED` + `claimId` |
| Placar, reservas, sessões, take-over | ✅ locks/constraints no Postgres |
| Migrações | ✅ `RUN_MIGRATIONS=false` nas réplicas extra (Prisma Migrate também usa advisory lock) |

O que **ainda não** funciona com várias réplicas:

| Peça | Problema |
|------|----------|
| Socket.IO | Sem adapter partilhado: um `emitToCourt` só chega às TVs ligadas à mesma réplica; `fetchSockets()` (revogar TV) só vê a própria réplica; long-polling precisa de sticky sessions |
| Rate limit (`@nestjs/throttler`) | Contadores em memória: o limite efetivo multiplica-se pelo número de réplicas |
| Bloqueio de login (`LoginAttempts`) | Em memória, por réplica |
| Cache do JWT (15 s) | Por réplica (aceitável) |
| Uploads locais (`MEDIA_DIR`) | Volume local; com várias réplicas precisa de volume partilhado ou R2/S3 |

## Decisão

Manter **uma réplica** da API. A carga esperada (um estabelecimento, dezenas de TVs e telemóveis) cabe com folga numa instância, e acrescentar Redis só para isto traria mais uma peça a operar, fazer backup e monitorizar.

## Quando revisitar

Qualquer um destes sinais:

- Mais de um estabelecimento ativo (Fase 8, multi-tenant) ou mais de ~200 sockets simultâneos;
- Necessidade de deploy sem interrupção (rolling update);
- CPU da API acima de 70 % de forma sustentada.

## Caminho para escalar (quando for preciso)

1. Redis gerido (ou contentor com volume e backup) na rede do Coolify.
2. `@socket.io/redis-adapter` no `RealtimeGateway`; `fetchSockets()` passa a ver todas as réplicas.
3. Gateway nginx com `ip_hash` (sticky) para o long-polling, ou forçar `transports: ['websocket']` nos clientes.
4. `ThrottlerModule` com storage Redis; `LoginAttempts` em Redis (`INCR` + `EXPIRE`).
5. Mídia só em R2/S3 (sem `local`/`network`) ou volume partilhado.
6. Réplicas extra com `RUN_MIGRATIONS=false`.

## Consequências

- Um reinício da API desliga as TVs por alguns segundos (reconectam sozinhas com backoff e `state:sync`).
- Não é preciso Redis agora.
- Os workers, o outbox e as garantias de dados já estão prontos para várias réplicas — escalar fica limitado aos passos 1–5 acima.
