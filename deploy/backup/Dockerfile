# Sidecar de backup do ArenaSport: pg_dump (+ uploads opcionais) cifrado com GPG → S3/R2 ou pasta local.
FROM postgres:16-alpine
RUN apk add --no-cache aws-cli gnupg tar \
  && mkdir -p /backups
COPY backup.sh restore.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh
# Saudável se o último backup terminou há menos de 2× o intervalo.
HEALTHCHECK --interval=5m --timeout=10s --start-period=10m \
  CMD sh -c 'test -f /tmp/last_ok && [ $(( $(date +%s) - $(cat /tmp/last_ok) )) -lt $(( ${BACKUP_INTERVAL_SECONDS:-21600} * 2 )) ]'
ENTRYPOINT ["/usr/local/bin/backup.sh"]
