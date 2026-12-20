# Architecture

Multi-tenant SaaS for Indonesian UMKM: each business (tenant) gets an admin
dashboard and an independently addressable public website. One Next.js
application, one PostgreSQL database, shared schema with tenant-scoped rows.

Status of each part: see [implementation-status.md](implementation-status.md).

## Shape: modular monolith

```
src/
  app/                    Next.js routes (UI + REST handlers). Thin: parse, authorize, call a service.
    (auth)/               login, register
    dashboard/            account-level pages (business picker, onboarding)
    t/[tenantSlug]/       tenant dashboard
    api/v1/               versioned REST API
    site/[host]/          public storefront (Phase 5; reached only via proxy rewrite)
  proxy.ts                host-based routing (no database access)
  server/
    config/env.ts         validated environment
    db/                   Prisma clients + withTenant()
    http/                 API wrapper, cookies, CSRF, rate limiting, page auth
    modules/<domain>/     business logic, one folder per domain
  lib/                    client-safe utilities
  components/             UI (shadcn/ui on Base UI)
```

### Domain modules

| Module | Owns | State |
|---|---|---|
| identity | users, sessions, refresh tokens, password hashing | implemented |
| tenancy | tenants, memberships, tenant context, hostname resolution | implemented |
| authorization | permission registry, role → permission mapping | implemented |
| subscription | plans, tenant subscriptions, entitlements | implemented; limits and features enforced in the owning services (Phase 7) |
| audit | append-only audit log | implemented |
| business | business profile (canonical identity) | implemented |
| domains | custom domain lifecycle: TXT verification, routing check, primary, re-check job, TLS gate | implemented (Phase 7) |
| catalog, inventory, customers | products, variants, stock ledger, reservations, purchasing | implemented (Phase 4) |
| website, storefront, seo | template releases, revisions, public site, structured data | implemented (Phase 5) |
| commerce | settings, shipping methods, checkout, orders, payment adapters, webhooks, expiry | implemented (Phase 6) |
| reports | tenant business overview (sales, open orders, best sellers, low stock) | implemented (Phase 7) |
| platform | platform admin (tenants, users, plans, usage, audit), purge, job heartbeats, retention, readiness | implemented (Phase 7) |
| notifications | — | not started (no email provider) |

**Boundary rule.** A module changes another module's tables only through that
module's exported service functions, or inside an explicitly documented
application workflow that runs in one transaction (e.g. *checkout* calls
inventory's `reserveStock()` while creating the order, in one transaction).
Services take a `TenantContext` (or a resolved storefront tenant) — never a raw
tenant id from a request.

**Files that are deliberately isomorphic** (imported by both server and
client): `modules/*/schemas.ts`, `authorization/permissions.ts`,
`tenancy/hostname.ts`. They contain no I/O and no `server-only` import.
Everything else under `server/` imports `server-only`.

There is no separate repository layer. Prisma is already a typed query
builder; wrapping each query in a repository function added indirection with
no second implementation to justify it. Queries live in the module's service
files, always inside `withTenant()` for tenant data, and always with an
explicit `tenantId` filter (RLS is the backstop, not the primary filter).

## Request routing

```
Host header ──► proxy.ts ──► classifyHost()
   app.<platform>             → dashboard + /api/v1 (normal routes); /site/* blocked
   <slug>.<platform-root>     → routeStorefrontRequest() → rewrite /site/<tenantId>/<path> | 301 | 404
   any other valid hostname   → same
   apex / reserved / malformed→ 404 (apex redirects to the app)
```

For storefront hosts the proxy reads the database through the system role
(`src/server/modules/storefront/router.ts`): only hostnames in
`tenant_domains` with status `ACTIVE` of an `ACTIVE` tenant resolve; a
non-primary host is 301-redirected to the primary one; unknown pages,
unpublished sites, and draft products get a real 404, renamed slugs a 301.
The status must be decided here because Cache Components streams pages with
status 200. There is no default tenant. Canonical URLs are built from the
tenant's primary domain in the database, never from the request `Host`
header (host-header injection). `/media/*` is served on every host.
Details: [website-engine.md](website-engine.md#request-flow).

## Dashboard rendering

Next.js 16 with Cache Components. Anything that reads the session sits behind
a `<Suspense>` boundary; the static shell (layout chrome, skeletons) streams
first. When the access token is missing or expired the streamed part issues a
redirect through `GET /api/v1/auth/refresh?next=…`, which rotates the refresh
token and returns the user, or sends them to `/login`. The shell contains no
tenant data (verified by the HTTP smoke test in [testing.md](testing.md)).

Mutations go through the REST API (`/api/v1`) from client components, not
Server Actions, so there is a single mutation surface with one CSRF and
authorization story for the dashboard and any future clients.

## Data access and tenant isolation

Two runtime database roles, both distinct from the migration owner:

* `umkm_app` — Row Level Security enforced; used through `withTenant()`.
* `umkm_system` — bypasses RLS; used only by identity, tenant/host resolution,
  cross-tenant worker listings and platform administration (payment webhooks
  run under RLS).

Details: [tenant-isolation.md](tenant-isolation.md).

## Subsystems

### Website engine (Phase 5) — implemented
Template releases in code (immutable, pinned by key@version), a JSON draft
of registered sections, append-only published revisions, explicit template
upgrades, per-tenant cached storefront rendering with tag invalidation.
See [website-engine.md](website-engine.md).

### SEO / GEO (Phase 5) — implemented
Pure builders in `seo/seo.ts` produce metadata, JSON-LD, sitemap, robots and
llms.txt from the same view models the pages render; a rule-based checklist
without a score. See [seo-geo.md](seo-geo.md).

### Catalog and inventory (Phase 4)
Products have variants; price and SKU live on variants. Inventory is a
ledger: every quantity change is an append-only `stock_movements` row written
by the inventory service in the same transaction as the balance update, with
row locks (`SELECT … FOR UPDATE`) on `inventory_balances`. Available =
on-hand − reserved. Services (product type SERVICE) never require warehouses.

### Commerce (Phase 6)
One order model with a `channel` (WHATSAPP, ONLINE), a `status` and a
`payment_status` (fulfilment is part of `status`: CONFIRMED → SHIPPED →
COMPLETED). Prices are always recomputed server-side. Order lines snapshot
product data so deleting a product never alters history. Payment providers
(Midtrans, Xendit) sit behind an adapter interface. Webhooks are verified
with the tenant's own credential and deduplicated per tenant by provider
event key. A browser redirect is never treated as payment proof. Background
expiry runs in a separate worker process (`scripts/worker.ts`). Details:
[commerce-lifecycle.md](commerce-lifecycle.md).

### Operations (Phase 7) — implemented
* **Worker** (`scripts/worker.ts`): jobs `orders.expire`, `reservations.expire`,
  `domains.recheck` every pass and `retention.auth` hourly; each wrapped so one
  failure does not stop the others, each recording a heartbeat in
  `worker_heartbeats` that `/api/health/ready` reports.
* **Storage** behind `ObjectStorage`: `local` (disk) or `s3` (any S3-compatible
  store); `/media/*` serves both.
* **Domains**: tenants add a hostname, prove ownership by TXT, and the proxy
  routes it once ACTIVE; certificates are issued by an operator script
  (`scripts/domain-certs.ts`) and served by Nginx by SNI.
* **Platform admin** at `/admin`, a separate identity (`platform_admins`).
* Deployment: PM2 (`ecosystem.config.cjs`), Nginx (`deploy/nginx`), backups
  (`scripts/backup.sh`, `restore.sh`). See [deployment.md](deployment.md).

## Technology decisions

| Choice | Reason |
|---|---|
| Next.js 16.5 (App Router, Cache Components) | Current stable; Cache Components gives per-tenant `use cache` + `cacheTag` for storefront pages. |
| TypeScript 6.0 | TS 7 (native compiler) does not yet provide the compiler API Next.js type-checking uses. |
| Prisma 7.10 + `@prisma/adapter-pg` | `latest` npm tag pointed at an 8.0 release candidate; 7.10 is the newest stable. |
| PostgreSQL RLS | Defence in depth for tenant isolation; compatible with Prisma via transaction-local `set_config`. |
| Argon2id (`@node-rs/argon2`) | Memory-hard password hashing with prebuilt binaries (no compiler on Windows/VPS). |
| `jose` HS256 access tokens, opaque refresh tokens | Short-lived stateless access token; refresh tokens are hashed, rotated, and reuse-detected. |
| Rate limiting in PostgreSQL | Works across PM2 cluster workers without adding Redis before a feature needs it. |
| certbot + Nginx SNI lookup for custom-domain TLS | Works with the Nginx + PM2 stack the specification names; no extra proxy. Caddy on-demand TLS would remove the cron step and can use the `/api/v1/internal/tls-allowed` gate. |
| CSP without nonces | Nonces make every page dynamic (no Partial Prerendering / cached storefronts); see security.md. |
| shadcn/ui (`base-nova`, Base UI) | Project had no UI library; shadcn copies components into the repo so they can be adapted. |
| Docker (via Kiri) for local PostgreSQL; `embedded-postgres` for tests | Development database in a container (`npm run db:up`) since Phase 6. Tests still start an ephemeral embedded cluster, so they need no running services. |
| Redis / BullMQ | **Not added.** The background jobs (expiry, domain re-check, retention) are idempotent polling passes over PostgreSQL; expiry an idempotent polling loop over PostgreSQL with `SKIP LOCKED`; providers retry webhooks themselves. Reconsider when jobs need fan-out, delays per item, or retries with backoff (e.g. notifications). |
