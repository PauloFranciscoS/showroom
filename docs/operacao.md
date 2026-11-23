# Operação — backup, restauro, monitorização e retenção

Runbook de produção (Coolify). Complementa o [README](../README.md) (deploy) e o [database.md](./database.md).

---

## 1. Backup

### O que é guardado

| Serviço | Resource Coolify | O quê | Frequência | Destino |
|---------|------------------|-------|-----------|---------|
| `backup` | `arenasport-db` (`docker-compose.postgres.yml`) | `pg_dump -Fc` do banco | 6 h | S3/R2 `arenasport/db/` |
| `backup-files` | `arenasport-app` (`docker-compose.coolify.yml`) | tar do volume `arenasport_uploads` | 24 h | S3/R2 `arenasport/files/` |

Todos os ficheiros são **cifrados com GPG (AES-256)** antes de sair do servidor (`*.gpg`). Retenção: **14 dias** (`BACKUP_KEEP_DAYS`), mas nunca abaixo de **3 cópias** (`BACKUP_MIN_KEEP`). Se uma rodada falha, nada é apagado, o healthcheck fica unhealthy após 2 intervalos e nenhum ficheiro em texto claro fica no contentor.

> Se a mídia estiver em Cloudflare R2/S3, o `backup-files` só copia o que ainda estiver em disco (logo, legado). Os vídeos no R2 ficam com a durabilidade do próprio R2.

### Configurar (uma vez)

1. Crie um bucket **separado** no Cloudflare R2 (ex.: `arenasport-backups`) e um token R2 com permissão só nesse bucket.
2. Gere uma frase forte para `BACKUP_PASSPHRASE` e **guarde-a fora do servidor** (gestor de senhas). Sem ela os backups são ilegíveis.
3. Em **ambos** os resources (`arenasport-db` e `arenasport-app`), defina:

| Variável | Exemplo |
|----------|---------|
| `BACKUP_PASSPHRASE` | (secret) |
| `BACKUP_S3_BUCKET` | `arenasport-backups` |
| `BACKUP_S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `BACKUP_S3_ACCESS_KEY_ID` / `BACKUP_S3_SECRET_ACCESS_KEY` | token R2 (secret) |
| `BACKUP_KEEP_DAYS` | `14` (opcional) |

4. Redeploy. No log do serviço `backup` deve aparecer `ok (AAAAMMDDTHHMMSSZ)`. Sem configuração o serviço fica **unhealthy** e escreve `backups DESLIGADOS` (o Postgres não é afetado).

### Restaurar

Faça sempre primeiro num banco **novo** e confira antes de trocar.

```bash
# Dentro do contentor de backup do resource arenasport-db (Coolify → Terminal):
RESTORE_DB=arenasport_restore RESTORE_CONFIRM=arenasport_restore restore.sh latest   # ou db-AAAAMMDDTHHMMSSZ.dump.gpg
psql -d arenasport_restore -c 'select count(*) from "Booking"'
```

Para restaurar em produção: pare o resource `arenasport-app`, rode `RESTORE_DB=arenasport RESTORE_CONFIRM=arenasport RESTORE_FORCE_PROD=yes restore.sh <ficheiro>` e volte a subir a app (o `migrate deploy` do arranque aplica migrações mais novas que o backup). Salvaguardas: `RESTORE_DB` é obrigatório, a confirmação tem de repetir o nome do banco, o banco em uso exige `RESTORE_FORCE_PROD=yes` e o `pg_restore` para no primeiro erro.

Uploads: descarregue `files-*.tar.gz.gpg`, `gpg -d` com a mesma frase e extraia para o volume `arenasport_uploads`.

### Teste de restauro

Mensal: restaurar o último backup em `arenasport_restore`, conferir contagens (`Booking`, `Court`, `User`) e apagar o banco de teste. O procedimento foi validado em 2026-11-18 (backup → S3 → restauro num banco novo, com a constraint `booking_no_overlap` e as 17 migrações preservadas; frase errada recusada).

---

## 2. Saúde e monitorização

| Onde | O quê |
|------|-------|
| `https://arena.pfstech.com.br/api/health` | `{ ok, integrity: { missing: [] } }` — `missing` não vazio = garantia do banco em falta (ver database.md) |
| Healthchecks Docker | `api` (`/api/health`), `admin` (`/login`), `gateway`/`tv`/`control` (`/__health`), `openwa` (imagem), `postgres` (`pg_isready`), `backup` (último backup < 2 × intervalo) |
| Logs | JSON (pino) com `req.id` = cabeçalho `X-Request-Id`. Sem tokens, senhas, cookies nem query strings |
| Erros | Sentry opcional: defina `SENTRY_DSN` (e `SENTRY_ENVIRONMENT`). Não envia PII, cabeçalhos, corpos nem query |

**Monitor de disponibilidade (recomendado, fora do servidor):** UptimeRobot / Better Stack / Uptime Kuma noutra máquina, a cada 1 min, em:

- `https://arena.pfstech.com.br/api/health` (esperar `"ok":true` e `"missing":[]`)
- `https://tv-arena.pfstech.com.br/__health`
- `https://control-arena.pfstech.com.br/__health`

Variáveis: `LOG_LEVEL` (`info` em produção), `SENTRY_TRACES_SAMPLE_RATE` (default `0`).

---

## 3. Retenção de dados

Worker `retention` (5 min após o arranque e depois a cada 6 h, um executor entre réplicas, em lotes de 5000). Apaga **só**:

| Tabela | Regra | Variável (dias) |
|--------|-------|-----------------|
| `NotificationOutbox` | `sent`/`cancelled` mais antigas que N; `failed` mais antigas que 2N; **pendentes nunca** | `RETENTION_OUTBOX_DAYS` (90) |
| `AuditLog` | mais antigos que N | `RETENTION_AUDIT_DAYS` (365) |
| `ScoreEvent` | de partidas **terminadas**, mais antigos que N (o placar final fica no `Match`) | `RETENTION_SCORE_EVENTS_DAYS` (180) |
| `ControlToken` | inativos revogados há mais de N | `RETENTION_CONTROL_TOKEN_DAYS` (30) |
| `PairingRequest`, `ResetIntent` | expirados há mais de 1 dia | — |

Reservas, partidas, sessões, avaliações e cadastros não são tocados. A auditoria não guarda senhas/tokens/chaves (`[redacted]`).

---

## 4. Migrações e réplicas

- O arranque da API corre `prisma migrate deploy` + bootstrap. Com mais de uma réplica, defina `RUN_MIGRATIONS=false` nas extra.
- Hoje: **uma réplica** — ver [ADR 0001](./adr/0001-replicas-da-api.md).
- OpenWA fixo em `0.30.3` (antes `:latest`). Para atualizar: mude a tag, faça deploy e teste o QR + um envio.

---

## 5. Testes

| Comando | O quê | Precisa |
|---------|-------|---------|
| `npm test` | unitários | — |
| `npm run test:int -w @arenasport/api` | concorrência (Postgres real) | `TEST_DATABASE_URL` |
| `npm run test:e2e` | admin + TV + controlo no navegador | Postgres em `localhost:55432` (ou `E2E_DATABASE_URL`), `npm run build`, `npx playwright install chromium` |

O E2E recria o banco `arena_e2e*` a cada execução (recusa outros nomes). Todos correm no CI (`.github/workflows/ci.yml`).
