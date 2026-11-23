#!/bin/sh
# Backup periódico: pg_dump (formato custom) + opcionalmente tar dos uploads,
# cifrados com GPG (AES-256, frase em BACKUP_PASSPHRASE) e enviados para S3/R2 ou pasta local.
#
# Variáveis:
#   PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE   ligação ao Postgres
#   BACKUP_PASSPHRASE        obrigatória — sem ela não há backup (e sem ela não há restauro!)
#   BACKUP_TARGET            s3 (default) | local
#   BACKUP_DIR               pasta local (default /backups)
#   S3_BUCKET S3_PREFIX S3_ENDPOINT   destino S3/R2 (endpoint do R2: https://<account>.r2.cloudflarestorage.com)
#   AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION (R2: auto)
#   BACKUP_INTERVAL_SECONDS  default 21600 (6 h)
#   BACKUP_KEEP_DAYS         default 14
#   FILES_DIR                se definido, também guarda um tar desta pasta (uploads locais)
#   RUN_ONCE=1               faz um backup e sai (testes / cron externo)
set -eu

#   SKIP_DB=1                só ficheiros (sidecar no resource da aplicação)

# Sem configuração mínima: não entra em crash-loop (o healthcheck fica unhealthy e o log explica).
missing=""
[ -n "${BACKUP_PASSPHRASE:-}" ] || missing="$missing BACKUP_PASSPHRASE"
[ "${SKIP_DB:-0}" = "1" ] || [ -n "${PGHOST:-}" ] || missing="$missing PGHOST"
[ "${BACKUP_TARGET:-s3}" != "s3" ] || [ -n "${S3_BUCKET:-}" ] || missing="$missing S3_BUCKET"
if [ -n "$missing" ]; then
  echo "[backup] ERRO: variáveis em falta:$missing — backups DESLIGADOS"
  [ "${RUN_ONCE:-0}" = "1" ] && exit 1
  exec sleep infinity
fi
: "${PGDATABASE:=arenasport}"
BACKUP_TARGET="${BACKUP_TARGET:-s3}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
S3_PREFIX="${S3_PREFIX:-arenasport}"
INTERVAL="${BACKUP_INTERVAL_SECONDS:-21600}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

PASSFILE="$(mktemp)"
chmod 600 "$PASSFILE"
printf '%s' "$BACKUP_PASSPHRASE" > "$PASSFILE"
WORK=""
cleanup_work() { [ -n "$WORK" ] && rm -rf "$WORK"; WORK=""; }
trap 'rm -f "$PASSFILE"; cleanup_work' EXIT INT TERM

# Nunca apagar abaixo deste número de backups, mesmo que sejam antigos.
MIN_KEEP="${BACKUP_MIN_KEEP:-3}"

log() { echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

s3() {
  if [ -n "${S3_ENDPOINT:-}" ]; then aws --endpoint-url "$S3_ENDPOINT" s3 "$@"; else aws s3 "$@"; fi
}

# NOTA: chamadas dentro de `if`/`||` desligam o `set -e` — por isso cada passo
# verifica o próprio resultado com `|| return 1`.
encrypt() {
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASSFILE" \
    --symmetric --cipher-algo AES256 --compress-algo zlib -o "$2" "$1" || return 1
  [ -s "$2" ] || return 1
}

ship() {
  name="$(basename "$1")"
  if [ "$BACKUP_TARGET" = "s3" ]; then
    s3 cp --only-show-errors "$1" "s3://$S3_BUCKET/$S3_PREFIX/$name" || return 1
  else
    mkdir -p "$BACKUP_DIR" || return 1
    cp "$1" "$BACKUP_DIR/$name.part" && mv "$BACKUP_DIR/$name.part" "$BACKUP_DIR/$name" || return 1
  fi
  rm -f "$1"
  log "enviado $name"
}

list_backups() {
  # nomes (um por linha) do tipo indicado: db | files
  if [ "$BACKUP_TARGET" = "s3" ]; then
    s3 ls "s3://$S3_BUCKET/$S3_PREFIX/" | awk '{print $4}' | grep "^$1-" | sort
  else
    ls "$BACKUP_DIR" 2>/dev/null | grep "^$1-.*\.gpg$" | sort
  fi
}

prune_kind() {
  kind="$1"
  cutoff="$(date -u -d "@$(( $(date +%s) - KEEP_DAYS * 86400 ))" +%Y%m%dT%H%M%SZ)"
  all="$(list_backups "$kind")" || return 1
  total="$(printf '%s\n' "$all" | grep -c . || true)"
  removable=$(( total - MIN_KEEP ))
  [ "$removable" -gt 0 ] || return 0
  # Lista ordenada do mais antigo para o mais novo: só os primeiros `removable` podem sair.
  printf '%s\n' "$all" | head -n "$removable" | while read -r f; do
    ts="$(echo "$f" | sed -n 's/^[a-z]*-\([0-9]\{8\}T[0-9]\{6\}Z\)\..*/\1/p')"
    if [ -n "$ts" ] && [ "$ts" \< "$cutoff" ]; then
      if [ "$BACKUP_TARGET" = "s3" ]; then
        s3 rm --only-show-errors "s3://$S3_BUCKET/$S3_PREFIX/$f" && log "apagado $f (> $KEEP_DAYS dias)"
      else
        rm -f "$BACKUP_DIR/$f" && log "apagado $f (> $KEEP_DAYS dias)"
      fi
    fi
  done
}

backup_once() {
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  WORK="$(mktemp -d)" || return 1
  if [ "${SKIP_DB:-0}" != "1" ]; then
    log "pg_dump de $PGDATABASE@$PGHOST"
    pg_dump -Fc --no-owner --no-privileges -f "$WORK/db.dump" "$PGDATABASE" || { log "pg_dump falhou"; return 1; }
    [ -s "$WORK/db.dump" ] || { log "dump vazio"; return 1; }
    encrypt "$WORK/db.dump" "$WORK/db-$ts.dump.gpg" || { log "cifra falhou"; return 1; }
    rm -f "$WORK/db.dump"
    ship "$WORK/db-$ts.dump.gpg" || { log "envio falhou"; return 1; }
  fi
  if [ -n "${FILES_DIR:-}" ] && [ -d "$FILES_DIR" ]; then
    tar -C "$FILES_DIR" -czf "$WORK/files.tar.gz" . || { log "tar falhou"; return 1; }
    encrypt "$WORK/files.tar.gz" "$WORK/files-$ts.tar.gz.gpg" || { log "cifra falhou"; return 1; }
    rm -f "$WORK/files.tar.gz"
    ship "$WORK/files-$ts.tar.gz.gpg" || { log "envio falhou"; return 1; }
  fi
  cleanup_work
  # Só depois de um backup bem-sucedido: limpar antigos e marcar saúde.
  [ "${SKIP_DB:-0}" = "1" ] || prune_kind db || log "aviso: limpeza de antigos falhou"
  [ -z "${FILES_DIR:-}" ] || prune_kind files || log "aviso: limpeza de antigos falhou"
  date +%s > /tmp/last_ok
  log "ok ($ts)"
}

if [ "${RUN_ONCE:-0}" = "1" ]; then
  if backup_once; then exit 0; fi
  cleanup_work
  exit 1
fi

log "a cada ${INTERVAL}s, retenção ${KEEP_DAYS} dias (mín. ${MIN_KEEP}), destino $BACKUP_TARGET"
while true; do
  if ! backup_once; then
    cleanup_work
    log "FALHOU — último backup bom mantido; healthcheck ficará unhealthy se persistir"
  fi
  sleep "$INTERVAL"
done
