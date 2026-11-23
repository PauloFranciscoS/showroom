# Checklist de deploy — Fases 4 a 7 no Coolify

> **Deploy realizado em 2026-11-19** — `main` `968c165` → `cbf3553`, deploy `brtr1owrcfgcoibnlgcqk0xp` do `arenasport-app` (`finished`, ~6,5 min). Só o `arenasport-app`; o `postgres` não foi tocado (não há auto-deploy no push).
>
> Verificado em produção: `/api/health` com `integrity.missing: []`; login com a senha nova (cookie `HttpOnly` + `Secure`); escrita sem anti-CSRF → 401; senha de exemplo antiga → 401; logout 204; admin, TV, controlo e Socket.IO respondem; CSP/nosniff/`X-Request-Id` presentes.
>
> Pendente: `backup-files` fica **unhealthy** até configurar as `BACKUP_*` (o Coolify mostra o app como não saudável por isso); deploy do resource `postgres` com o backup; monitor externo. As 3 TVs aparecem offline desde 10–12/10 (anterior a este deploy) — ligar/reparear no local.

Validação feita em 2026-11-18 contra o Coolify de produção (**só leitura**) e uma simulação local completa do `docker-compose.coolify.yml`.

## Como o Coolify está configurado

| Resource | Tipo | Compose | Branch |
|----------|------|---------|--------|
| `arenasport-app` (`essrke9lwyc8ppgmcfnmwapm`) | Docker Compose | `/docker-compose.coolify.yml` | `main` |
| `postgres` (`jtjmepg84uglv12q9kh8ctkd`) | Docker Compose | `/docker-compose.postgres.yml` | `main` |

Último deploy da app: commit `6cb35c7` (2026-10-11). O deploy só acontece depois do merge em `main`.

## Simulação do upgrade (resultado)

Banco criado no estado exato da `main` (16 migrações, senha SMTP e `apiKey` em texto puro, reserva futura) e o compose de produção novo por cima:

- ✅ Todas as imagens buildam (após as correções abaixo); os 6 serviços sobem **healthy**
- ✅ 4 migrações novas aplicadas; `integrity.missing: []`
- ✅ Segredos legados cifrados no arranque; `apiKey` antiga continua a funcionar (agora em hash); hash e chave errada → 401
- ✅ Reservas antigas preservadas; constraint `booking_no_overlap` criada
- ✅ Login por cookie `HttpOnly`; escrita sem cabeçalho anti-CSRF → 401; senha antiga do admin recusada
- ✅ Socket.IO pelo gateway; TV, controlo e admin respondem; CSP/HSTS/nosniff presentes

### Problemas encontrados pela simulação (já corrigidos)

1. **Build do admin falhava no Docker**: `socket.io-client` ficava aninhado em `apps/admin/node_modules` (fora da imagem). Versão alinhada com a TV + Dockerfile copia dependências aninhadas.
2. **Build da API estourava a memória (heap)**: o `googleapis` completo (~950 ficheiros de tipos) + `.d.ts` + testes no build. Troca para `@googleapis/drive`, `tsconfig.build.json` sem testes/declarações e `NODE_OPTIONS=--max-old-space-size=1536`. Memória do type-check: 1,67 GB → 0,37 GB.

## ✅ Variáveis ajustadas em 2026-11-18 (sem deploy)

- `DATA_ENCRYPTION_KEY` criada (64 caracteres aleatórios)
- `ADMIN_PASSWORD` trocada por senha forte (23 caracteres)
- `docker compose config` com as variáveis reais do Coolify: **OK**

Ver os valores: Coolify → `arenasport-app` → Environment Variables. **Guardar a `DATA_ENCRYPTION_KEY` e a nova senha num gestor de senhas.**

> Atenção: a versão em produção (`main`) também sincroniza a senha do admin a cada arranque. Qualquer restart do `arenasport-app` a partir de agora já passa a exigir a **senha nova** no login.

## Bloqueadores encontrados antes do ajuste (histórico)

| Variável | Hoje | Efeito se fizer deploy assim |
|----------|------|------------------------------|
| `DATA_ENCRYPTION_KEY` | **ausente** | O compose recusa subir (`required variable … missing`) |
| `ADMIN_PASSWORD` | **senha de exemplo pública** | A API pára no arranque (`ADMIN_PASSWORD fraco`) |

Restantes obrigatórias OK: `JWT_SECRET` e `JWT_REFRESH_SECRET` (32 caracteres, diferentes), `CORS_ORIGIN`, `POSTGRES_*`.

## Passos para o deploy (quando autorizado)

1. ~~Variáveis~~ (feito). Opcional/recomendado no `arenasport-app` → Environment Variables:
   - Recomendado: rodar `JWT_SECRET`/`JWT_REFRESH_SECRET` (os atuais estiveram em repositório? se sim, trocar)
   - Opcional: `SENTRY_DSN`, `BACKUP_*` (ver [operacao.md](./operacao.md))
2. Merge de `fase-7/refatoracao` em `main` e push.
3. Deploy do `arenasport-app`; acompanhar até `finished`; conferir:
   - `https://arena.pfstech.com.br/api/health` → `ok: true`, `integrity.missing: []`
   - Log da API: migrações aplicadas, `Segredos cifrados…`, sem `Garantias do banco em falta`
   - Login no painel (todos os utilizadores precisam de entrar de novo); TV pareada continua; QR dos controlos: escanear de novo
4. Resource `postgres`: o próximo deploy acrescenta o serviço `backup`. Fazê-lo **à parte**, em horário calmo, depois de configurar o bucket R2 e as `BACKUP_*` no resource `postgres`.
5. Monitor externo em `/api/health`.

## Rollback

`main` anterior = `968c165`. As migrações novas só **acrescentam** (colunas, índices, constraint, tabela `WorkerLease`) — a versão anterior continua a funcionar com o schema novo, exceto: `apiKey` passa a hash (a integração externa continua a funcionar só na versão nova) e os segredos ficam cifrados (a versão antiga leria `enc:v1:…` como senha). Em rollback, voltar a colar a senha SMTP / chave OpenWA na Configuração.
