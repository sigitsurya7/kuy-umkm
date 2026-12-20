# Deployment

## Local development

Requirements: Node.js ≥ 22.12 (developed on 26.x) and Docker. This machine
uses **Kiri** as the Docker runtime. Its `docker.exe` lives in
`%LOCALAPPDATA%\Kiri\bin`; open a new terminal after installing Kiri so it is
on `PATH`.

```bash
npm install                 # also runs `prisma generate`
cp .env.example .env        # then fill secrets (see below)
npm run db:up               # PostgreSQL 18 in Docker on 127.0.0.1:54329 + runtime role passwords
npm run db:migrate          # apply migrations (db:migrate:dev when changing the schema)
npm run db:seed             # reference data (default plan)
npm run dev                 # terminal 1: http://app.localhost:3000
npm run worker              # terminal 2: expiry, domain re-check, retention every 60 s
npm run db:down             # stop PostgreSQL (data stays in the `pgdata` volume)
docker compose --profile s3 up -d s3   # optional: S3-compatible storage (SeaweedFS) on 127.0.0.1:8333
```

`docker-compose.yml` reads `LOCAL_PG_PORT` and `LOCAL_PG_PASSWORD` from
`.env`, so the `.env.example` connection strings work unchanged. Without
Docker, `npm run db:local` still starts an embedded PostgreSQL on the same
port (do not run both). Its data in `.data/postgres` is separate from the
Docker volume. Tests always use their own ephemeral cluster.

`*.localhost` resolves to 127.0.0.1 in modern browsers, so tenant
subdomains work locally as `http://<slug>.localhost:3000` (from Phase 5).

Generate secrets: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
for `AUTH_JWT_SECRET` and the role passwords; `randomBytes(32).toString('base64')`
for `DATA_ENCRYPTION_KEY`.

## Production (VPS, Nginx, PM2)

Status: every file below exists and was checked as noted, but **no VPS
deployment has been done yet**. Work through the checklist at the end on the
first deployment.

### Server layout
```
Nginx :80/:443 ──► next start (PM2, 127.0.0.1:3000) ──► PostgreSQL 16+
                    worker     (PM2 fork)                    ──► storage (disk or R2/S3)
certbot (cron: npm run domain-certs, systemd timer: certbot renew)
backup   (cron: npm run backup → off-site copy)
```

### 1. PostgreSQL
Create the database **with UTF8 encoding** and an owner role used only for
migrations and backups (`DATABASE_URL`). Then, from the app directory:
```bash
npm run db:migrate          # prisma migrate deploy (creates umkm_app / umkm_system NOLOGIN)
npm run db:roles            # login + passwords from DB_APP_PASSWORD / DB_SYSTEM_PASSWORD
npm run db:seed             # default plan
```
`APP_DATABASE_URL` / `SYSTEM_DATABASE_URL` use the runtime roles — never the owner.

### 2. Application
```bash
npm ci                      # dev dependencies are needed for the build and the worker (tsx)
cp .env.example .env        # fill every value; see "Environment" below
npm run build
pm2 start ecosystem.config.cjs && pm2 save && pm2 startup
npm run platform-admin -- grant <email> SUPER_ADMIN   # after that user has registered
```
`ecosystem.config.cjs` runs `umkm-web` (PM2 cluster mode, **one instance** by
default, bound to 127.0.0.1) and one `umkm-worker`. More web instances
(`UMKM_WEB_INSTANCES`) are safe for data but each keeps its own storefront
cache, so edits can take minutes to show on the others (website-engine.md →
Caching).
Logs go to `logs/` (`UMKM_LOG_DIR`); add `pm2 install pm2-logrotate`.
Deploying a new version: `git pull && npm ci && npm run db:migrate && npm run build && pm2 reload ecosystem.config.cjs`.

Without the worker, unpaid and unconfirmed orders never expire (stock stays
held), pending domains are not re-checked and old sessions are not purged —
`/api/health/ready` shows its jobs as `stale`.

### 3. Environment
Production values that differ from `.env.example`:
* `APP_ORIGIN=https://<app host>` (cookies are `Secure`, HSTS and
  `upgrade-insecure-requests` are on only with https), `STOREFRONT_PROTOCOL=https`,
  `STOREFRONT_PORT=` (empty).
* `PLATFORM_ROOT_DOMAIN`, `PLATFORM_APP_HOST` (e.g. `contoh.id`, `app.contoh.id`).
* `DOMAIN_A_RECORDS=<server IPv4>` and/or `DOMAIN_CNAME_TARGET=<hostname>` —
  shown to tenants as DNS instructions, and required for the routing check
  that stops certificate requests for domains not pointing here.
* Storage: `STORAGE_DRIVER=local` with `STORAGE_LOCAL_DIR` on a persistent
  disk (single server), or `STORAGE_DRIVER=s3` with the `S3_*` values.
  Check with `npm run storage:check` (`-- --create-bucket` creates it).
* Fresh secrets for `AUTH_JWT_SECRET`, `DATA_ENCRYPTION_KEY`, role passwords.
  Losing `DATA_ENCRYPTION_KEY` makes stored payment credentials unreadable
  (tenants re-enter them); keep it in the password manager, not only on the server.

### 4. DNS and TLS
* `A` records: `<app host>`, `<root domain>`, `*.<root domain>` → server.
* App host certificate (HTTP-01 is fine) and a **wildcard** certificate for
  `*.<root domain>` (DNS-01, with the DNS provider's certbot plugin), stored
  as `/etc/letsencrypt/live/<app host>/` and `/etc/letsencrypt/live/<root domain>/`.
* Nginx: render `deploy/nginx/umkm-platform.conf` (command in its header),
  `mkdir -p /var/www/acme`, `nginx -t && systemctl reload nginx`. It passes
  `Host` unchanged, overwrites `X-Real-IP` (rate limits trust it), blocks
  `/api/v1/internal/` and serves ACME challenges on port 80 for every host.
* Custom domains: root cron entry, every 15 minutes:
  ```
  */15 * * * * cd /srv/umkm && npm run -s domain-certs -- --email ops@<domain> --prune >> logs/domain-certs.log 2>&1
  ```
  It requests certificates (HTTP-01 via `/var/www/acme`) only for ACTIVE
  domains of ACTIVE tenants that point at the server, backs off 6 hours after
  a failure and, with `--prune`, deletes certificates it issued for domains
  that were removed. Try `--dry-run` and `--staging` first.
  `deploy/certbot/deploy-hook.sh` (stored with each certificate, so renewals
  run it too) makes the key readable by Nginx's group (`NGINX_GROUP`,
  default `www-data`) and reloads Nginx. This is required: custom-domain
  certificates are loaded per handshake by unprivileged worker processes —
  tested in an nginx 1.29 container, where a root-only key fails the handshake.
  Renewal: certbot's packaged `certbot renew` timer.

### 5. Payment providers
In the Midtrans / Xendit dashboard set the notification URL shown on the
tenant's *Penjualan* page (`https://<app host>/api/v1/webhooks/<provider>/<tenantId>`).
It must be reachable over public HTTPS.

## Monitoring
* **Liveness** `GET /api/health` → `{"status":"ok"}` (process up; no DB).
* **Readiness** `GET /api/health/ready` → 200 `ok` / 503 `degraded` from a
  database query and a storage check, with timings; `jobs[]` lists each worker
  job's last finish, `stale` (no finish within 10 min; 2 h for
  `retention.auth`) and `failing` (last run threw). Worker problems do not make
  it 503, so a load balancer does not drop healthy web instances; alert on
  `stale`/`failing` separately. Responses are `no-store` and contain no error text.
* Point an external uptime monitor at both URLs on the app host.
* **Logs** are JSON lines (`level`, `msg`, context) on stdout/stderr, collected
  by PM2 in `logs/`. Unhandled render/route errors are logged by
  `src/instrumentation.ts` with the `digest` the user sees on the error page,
  so a support report can be matched to the log line. Nothing is shipped to an
  external service yet.
* Useful greps: `"level":"error"`, `request_error`, `worker.pass_failed`,
  `domain_cert_failed`, `readiness_check_failed`, `webhook_failed`, `webhook_rejected`.

## Backups
* `npm run backup` (= `scripts/backup.sh`, needs `pg_dump`/`pg_restore` of the
  server's major version) writes `backups/umkm-<UTC>.dump` (custom format,
  checked with `pg_restore --list` before it is kept) + `.sha256`, a
  `media-<UTC>.tar.gz` of local uploads when `STORAGE_DRIVER=local`, and
  prunes files older than `BACKUP_KEEP_DAYS` (14).
* Suggested cron (daily 02:30) and an off-site copy:
  ```
  30 2 * * * cd /srv/umkm && npm run -s backup >> logs/backup.log 2>&1 && rclone sync backups remote:umkm-backups
  ```
* With object storage, enable bucket versioning / replication at the provider;
  the script does not copy buckets.
* For a recovery point under 24 h, add WAL archiving / point-in-time recovery
  (e.g. pgBackRest or the managed database's PITR) — not set up here.

### Restore
```bash
pm2 stop umkm-web umkm-worker
createdb -E UTF8 umkm_restored
RESTORE_DATABASE_URL=postgresql://<owner>@<host>/umkm_restored sh scripts/restore.sh backups/umkm-<UTC>.dump
DATABASE_URL=postgresql://<owner>@<host>/umkm_restored npm run db:roles
# point the three *_DATABASE_URL values at umkm_restored, then
npm run db:migrate && pm2 start ecosystem.config.cjs
```
The script checks the checksum, refuses a non-empty target, creates the
runtime roles if the server lacks them and restores in one transaction.
Media: `tar -xzf backups/media-<UTC>.tar.gz -C <STORAGE_LOCAL_DIR>`.

Verified on 2026-12-20 in the local PostgreSQL 18 container: backup of the
development database, restore into a scratch database, identical row counts
in all 44 tables, 37 RLS policies, triggers and grants present, `umkm_app`
without a tenant sees no rows; a second restore was refused.

## First deployment checklist
- [ ] Database created UTF8; migrate, roles, seed done; app uses runtime roles
- [ ] `.env` production values; `npm run storage:check` passes
- [ ] `npm run build`; PM2 web + worker online; `pm2 save`/`startup`
- [ ] Nginx config rendered, `nginx -t` passes; app, wildcard certificates installed
- [ ] `curl https://<app host>/api/health/ready` → 200 with fresh jobs
- [ ] Security headers present (`curl -I https://<app host>/login`), HSTS included
- [ ] A tenant subdomain serves its storefront over https
- [ ] Custom domain end to end: add → TXT → verify → `domain-certs` issues →
      https works → make primary → old host 301s
- [ ] `npm run backup` + off-site copy; a test restore into a scratch database
- [ ] Platform admin granted; `/admin` reachable for them, 404 for others
- [ ] Payment provider sandbox: one payment, one expiry, webhook received
- [ ] Uptime monitor on `/api/health` and `/api/health/ready`
