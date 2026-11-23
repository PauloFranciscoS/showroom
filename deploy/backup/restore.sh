#!/bin/sh
# Restaura um backup cifrado para um banco Postgres.
#   restore.sh <ficheiro.gpg | s3-key | latest>
# Variáveis: as mesmas do backup.sh (PG*, BACKUP_PASSPHRASE, BACKUP_TARGET, S3_*), mais:
#   RESTORE_DB          banco de destino — OBRIGATÓRIO (teste sempre num banco novo primeiro)
#   RESTORE_CONFIRM     tem de ser igual ao nome do banco de destino (--clean substitui objetos)
#   RESTORE_FORCE_PROD  "yes" para permitir RESTORE_DB = PGDATABASE (banco em uso pela app)
set -eu

: "${BACKUP_PASSPHRASE:?defina BACKUP_PASSPHRASE}"
: "${PGHOST:?defina PGHOST}"
SRC="${1:?uso: restore.sh <ficheiro.gpg|chave-s3|latest>}"
TARGET_DB="${RESTORE_DB:?defina RESTORE_DB (ex.: arenasport_restore)}"
case "$TARGET_DB" in *[!a-zA-Z0-9_]*) echo "RESTORE_DB inválido"; exit 2;; esac
[ "${RESTORE_CONFIRM:-}" = "$TARGET_DB" ] || { echo "Confirme com RESTORE_CONFIRM=$TARGET_DB"; exit 2; }
if [ "$TARGET_DB" = "${PGDATABASE:-}" ] && [ "${RESTORE_FORCE_PROD:-}" != "yes" ]; then
  echo "RESTORE_DB é o banco em uso ($TARGET_DB). Pare a app e defina RESTORE_FORCE_PROD=yes."; exit 2
fi
BACKUP_TARGET="${BACKUP_TARGET:-s3}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
S3_PREFIX="${S3_PREFIX:-arenasport}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

s3() {
  if [ -n "${S3_ENDPOINT:-}" ]; then aws --endpoint-url "$S3_ENDPOINT" s3 "$@"; else aws s3 "$@"; fi
}

work="$(mktemp -d)"
passfile="$work/pass"
printf '%s' "$BACKUP_PASSPHRASE" > "$passfile"
chmod 600 "$passfile"
trap 'rm -rf "$work"' EXIT

if [ "$SRC" = "latest" ]; then
  if [ "$BACKUP_TARGET" = "s3" ]; then
    SRC="$(s3 ls "s3://$S3_BUCKET/$S3_PREFIX/" | awk '{print $4}' | grep '^db-' | sort | tail -1)"
  else
    SRC="$(ls "$BACKUP_DIR" | grep '^db-' | sort | tail -1)"
  fi
  [ -n "$SRC" ] || { echo "Nenhum backup encontrado"; exit 1; }
  echo "[restore] mais recente: $SRC"
fi

if [ -f "$SRC" ]; then
  cp "$SRC" "$work/in.gpg"
elif [ "$BACKUP_TARGET" = "s3" ]; then
  s3 cp --only-show-errors "s3://$S3_BUCKET/$S3_PREFIX/$(basename "$SRC")" "$work/in.gpg"
else
  cp "$BACKUP_DIR/$(basename "$SRC")" "$work/in.gpg"
fi

gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$passfile" -o "$work/db.dump" -d "$work/in.gpg"
if ! psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$TARGET_DB'" | grep -q 1; then
  createdb "$TARGET_DB"
fi
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error -d "$TARGET_DB" "$work/db.dump"
echo "[restore] restaurado em $TARGET_DB"
