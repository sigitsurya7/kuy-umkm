#!/bin/sh
# Database (and local media) backup — docs/deployment.md → "Backups".
#
#   npm run backup                       # uses DATABASE_URL from the environment or .env
#   BACKUP_DIR=/var/backups/umkm sh scripts/backup.sh
#
# Produces, in BACKUP_DIR (default ./backups):
#   umkm-<UTC timestamp>.dump          pg_dump custom format (compressed, restorable
#                                      table by table with pg_restore)
#   umkm-<UTC timestamp>.dump.sha256   checksum
#   media-<UTC timestamp>.tar.gz       uploads, only with STORAGE_DRIVER=local
# and deletes files of both kinds older than BACKUP_KEEP_DAYS (default 14).
#
# The dump is read back with `pg_restore --list` before it is kept, so a
# truncated file never replaces a good one. Copy BACKUP_DIR off the server
# (rclone, restic, provider snapshots): a backup on the same disk is not a
# backup. Restore with scripts/restore.sh; test that regularly.
#
# Runs as the migration owner (DATABASE_URL), which owns every object and so
# dumps schema, policies and grants completely. umkm_app would only see rows
# allowed by RLS; the app's credentials are never needed for backups.
set -eu

env_value() {
  # Reads one KEY=value line from .env without evaluating the file.
  [ -f .env ] || return 0
  sed -n "s/^$1=//p" .env | tail -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"
}

DATABASE_URL="${DATABASE_URL:-$(env_value DATABASE_URL)}"
STORAGE_DRIVER="${STORAGE_DRIVER:-$(env_value STORAGE_DRIVER)}"
STORAGE_LOCAL_DIR="${STORAGE_LOCAL_DIR:-$(env_value STORAGE_LOCAL_DIR)}"
BACKUP_DIR="${BACKUP_DIR:-$(env_value BACKUP_DIR)}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-$(env_value BACKUP_KEEP_DAYS)}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"

if [ -z "$DATABASE_URL" ]; then
  echo '{"level":"error","msg":"backup_failed","error":"DATABASE_URL is not set"}' >&2
  exit 1
fi

umask 077
mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$BACKUP_DIR/umkm-$stamp.dump"
tmp="$dump.partial"
trap 'rm -f "$tmp"' EXIT

pg_dump --format=custom --compress=6 --file="$tmp" "$DATABASE_URL"
pg_restore --list "$tmp" > /dev/null
mv "$tmp" "$dump"
( cd "$BACKUP_DIR" && sha256sum "umkm-$stamp.dump" > "umkm-$stamp.dump.sha256" )
size="$(wc -c < "$dump" | tr -d ' ')"
echo "{\"level\":\"info\",\"msg\":\"backup_database_done\",\"file\":\"$dump\",\"bytes\":$size}"

if [ "${STORAGE_DRIVER:-local}" = "local" ]; then
  media_dir="${STORAGE_LOCAL_DIR:-.data/uploads}"
  if [ -d "$media_dir" ]; then
    tar -czf "$BACKUP_DIR/media-$stamp.tar.gz" -C "$media_dir" .
    echo "{\"level\":\"info\",\"msg\":\"backup_media_done\",\"file\":\"$BACKUP_DIR/media-$stamp.tar.gz\"}"
  fi
else
  # Object storage: enable bucket versioning / provider replication instead.
  echo '{"level":"info","msg":"backup_media_skipped","reason":"object storage"}'
fi

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'umkm-*.dump' -o -name 'umkm-*.dump.sha256' -o -name 'media-*.tar.gz' \) -mtime +"$BACKUP_KEEP_DAYS" -print -delete \
  | sed 's/.*/{"level":"info","msg":"backup_pruned","file":"&"}/'
