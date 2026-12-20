# Platform UMKM

Multi-tenant platform for Indonesian small businesses: an admin dashboard per
business and an independently addressable public website (platform subdomain
or custom domain), with catalog, inventory, WhatsApp and online orders, and a
built-in SEO/GEO foundation.

**Current state:** phases 1–7 done locally: foundation (auth, tenants, RBAC,
RLS isolation, host routing), catalog and inventory, website engine and
storefront with SEO/GEO, commerce (cart, WhatsApp and online checkout,
Midtrans/Xendit webhooks, orders, expiry worker), and production readiness
(platform admin, custom domains, plan enforcement, security headers, health
checks, S3 storage, PM2/Nginx/certbot configuration, backups). **Not yet
deployed to a VPS**; payment providers not yet tested with real sandbox keys.
Details: [docs/implementation-status.md](docs/implementation-status.md).

## Quick start

```bash
npm install
cp .env.example .env          # fill in secrets
npm run db:up                 # PostgreSQL in Docker (Kiri on this machine)
npm run db:migrate
npm run db:seed
npm run dev                   # http://app.localhost:3000
npm run worker                # second terminal: expiry, domain re-check, retention
npm run platform-admin -- grant <email> SUPER_ADMIN   # optional: access to /admin
```

```bash
npm run backup                # pg_dump to ./backups (needs pg_dump + sh; restore: scripts/restore.sh)
npm run storage:check         # storage driver round trip
npm test                      # integration tests on an ephemeral PostgreSQL
npm run typecheck && npm run lint && npm run build
```

## Documentation

| | |
|---|---|
| [architecture](docs/architecture.md) | modules, routing, decisions |
| [tenant-isolation](docs/tenant-isolation.md) | how tenants are kept apart |
| [authorization](docs/authorization.md) | roles and permissions |
| [database-design](docs/database-design.md) | current schema and target model |
| [api-reference](docs/api-reference.md) | REST API v1 |
| [inventory-lifecycle](docs/inventory-lifecycle.md) | stock ledger and reservations |
| [website-engine](docs/website-engine.md) | templates, revisions, storefront cache |
| [commerce-lifecycle](docs/commerce-lifecycle.md) | checkout, orders, payments, worker |
| [seo-geo](docs/seo-geo.md) | SEO/GEO design |
| [security](docs/security.md) | controls in place and gaps |
| [testing](docs/testing.md) | how tests run, scenario coverage |
| [deployment](docs/deployment.md) | local setup, production (PM2, Nginx, TLS), monitoring, backups |
| [implementation-status](docs/implementation-status.md) | what is done, open decisions |
