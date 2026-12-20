#!/bin/sh
# Restores a dump made by scripts/backup.sh into an EMPTY database.
#
#   RESTORE_DATABASE_URL=postgresql://postgres:…@host/umkm_restore sh scripts/restore.sh backups/umkm-….dump
#
# Steps for a real recovery (docs/deployment.md → "Restore"):
#   1. stop the app and the worker (pm2 stop umkm-web umkm-worker)
#   2. createdb -E UTF8 umkm_restored   (never restore over the live database)
#   3. this script, then DATABASE_URL=… npm run db:roles to set role passwords
#   4. point APP_/SYSTEM_DATABASE_URL at the restored database and start again
#
# Roles are cluster-wide and not part of a dump: umkm_app and umkm_system are
# created here (NOLOGIN) when missing, so the restored grants and RLS policies
# refer to them. The restored _prisma_migrations table makes a later
# `prisma migrate deploy` apply only migrations newer than the backup.
set -eu

dump="${1:-}"
target="${RESTORE_DATABASE_URL:-}"
if [ -z "$dump" ] || [ ! -f "$dump" ] || [ -z "$target" ]; then
  echo "usage: RESTORE_DATABASE_URL=<empty database url> sh scripts/restore.sh <file.dump>" >&2
  exit 2
fi

if [ -f "$dump.sha256" ]; then
  ( cd "$(dirname "$dump")" && sha256sum -c "$(basename "$dump").sha256" > /dev/null )
  echo '{"level":"info","msg":"restore_checksum_ok"}'
fi

tables="$(psql "$target" -tAc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
if [ "$tables" != "0" ]; then
  echo "{\"level\":\"error\",\"msg\":\"restore_refused\",\"error\":\"target database is not empty ($tables tables)\"}" >&2
  exit 1
fi

psql "$target" -v ON_ERROR_STOP=1 -q <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'umkm_app') THEN
    CREATE ROLE umkm_app NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'umkm_system') THEN
    CREATE ROLE umkm_system NOLOGIN BYPASSRLS;
  END IF;
END $$;
SQL

# --no-owner: objects belong to the restoring (owner) role, whatever the role
# name was on the source server. Grants to the runtime roles are kept.
pg_restore --no-owner --exit-on-error --single-transaction --dbname="$target" "$dump"

summary="$(psql "$target" -tAc "SELECT (SELECT count(*) FROM tenants) || ' tenants, ' || (SELECT count(*) FROM users) || ' users, ' || (SELECT count(*) FROM orders) || ' orders, last migration ' || (SELECT migration_name FROM _prisma_migrations ORDER BY finished_at DESC NULLS LAST LIMIT 1)")"
echo "{\"level\":\"info\",\"msg\":\"restore_done\",\"summary\":\"$summary\"}"
echo "Next: DATABASE_URL=<this database> npm run db:roles  (sets runtime role passwords)"
