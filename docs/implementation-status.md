# Implementation status

Last updated: 2026-12-21. "Done" means implemented **and** verified as stated.

## Phase 1 — Audit ✅
The repository was empty. No PostgreSQL, Docker or Redis on the machine.
Baseline chosen: see [architecture.md](architecture.md#technology-decisions).

## Phase 2 — Technical design ✅ (for review)
Architecture, tenant isolation, authorization, database design (implemented +
target model), API conventions, SEO/GEO design, deployment plan.

## Phase 3 — Foundation ✅
| Item | State | Verified by |
|---|---|---|
| Project config (Next 16.5, TS strict, Tailwind 4, shadcn/ui, Prisma 7.10) | done | build, typecheck, lint clean |
| Local PostgreSQL without Docker (superseded in Phase 6 by Docker via `npm run db:up`; `db:local` still works) | done | `npm run db:local` |
| Foundation migration with RLS, roles, constraints | done | integration tests |
| Registration, login, logout, refresh rotation + reuse detection | done | tests + HTTP smoke test |
| Tenant creation (owner, profile, platform subdomain, plan) | done | tests + HTTP smoke test |
| Tenant context resolver (membership; hostname) | done | tests |
| RBAC: permission registry, roles, staff grants, member management | done | tests + HTTP smoke test |
| CSRF origin check, rate limiting, central error handling, audit log | done | HTTP smoke test, tests |
| Dashboard: login, register, business picker, onboarding, overview, team page | done | build + server-rendered HTML checked; **not visually verified in a browser** |
| Host routing proxy (app / storefront / invalid) | done | HTTP smoke test |

## Phase 4 — Business data ✅ (local storage)
| Item | State | Verified by |
|---|---|---|
| Migration `20261220005140_catalog_inventory` (20 tables, RLS on all, grants, CHECKs, partial uniques, append-only ledger) | done | applied locally + test DB |
| Business profile (identity, contacts, address, coordinates, hours, social links, service areas, time zone, logo/cover) | done | tests + HTTP smoke test |
| Image upload: decode-validate, re-encode to WebP, metadata stripped, local disk storage (`STORAGE_DRIVER=local`) | done | tests + HTTP smoke test |
| Categories, products (types, variants, attributes, images with alt text, SEO fields, slug redirects, soft delete), SKU uniqueness | done | tests + HTTP smoke test |
| Customers (normalized phone, unique per tenant, soft delete, search) | done | tests + HTTP smoke test |
| Warehouses, stock balances, ledger, adjustments, transfers, stock counts | done | tests + HTTP smoke test |
| Reservations with expiry release (service level; scheduler in Phase 6) | done | tests |
| Suppliers, purchase orders, partial/complete receiving | done | tests + HTTP smoke test |
| Plan limits enforced for products and warehouses | done | code path; the free plan is unlimited, so no limit is hit today |
| Dashboard pages for all of the above, permission-filtered navigation | done | build + all pages returned 200 over HTTP; **not visually verified in a browser** |

## Phase 5 — Website engine, storefront, SEO/GEO ✅ (local)
| Item | State | Verified by |
|---|---|---|
| Migration `20261220013531_website_seo` (websites, append-only revisions, RLS, CHECKs) | done | applied locally + test DB |
| Template releases (sederhana 1.0.0/1.1.0, hangat 1.0.0), 7 section types, draft → publish → revisions → restore, explicit upgrades | done | tests + HTTP smoke test |
| Storefront routing in the proxy (verified domains only, 301 to primary host, real 404/301 statuses) | done | tests + HTTP smoke test |
| Storefront pages: home, custom pages, product list/detail, category, contact, 404, holding page | done | HTTP smoke test; **not visually verified in a browser** |
| Per-tenant cache (`use cache`, tag `site:<id>`) with invalidation after mutations | done | HTTP smoke test |
| Metadata in `<head>`, canonical, OG, JSON-LD (Organization/LocalBusiness, WebSite, Product/Service, Breadcrumb, FAQ), sitemap, robots, llms.txt | done | tests + HTTP smoke test |
| Rule-based SEO checklist (no score), llms.txt toggle | done | tests + HTTP smoke test |
| Dashboard *Website* editor and *SEO & AI* page | done | build + pages 200 over HTTP; **not visually verified in a browser** |

## Phase 6 — Commerce, payments, shipping ✅ (local; providers not exercised live)
| Item | State | Verified by |
|---|---|---|
| Migrations `20261220021337_commerce` (8 tables, RLS forced, grants, CHECKs, append-only items/events/webhook events) and `20261220150000_webhook_event_key_per_tenant` | done | applied locally (Docker) + test DB; no schema drift |
| Local PostgreSQL in Docker via Kiri (`npm run db:up` / `db:down`, PostgreSQL 18) | done | migrations, seed, roles, worker, smoke test against it |
| Commerce settings, shipping methods (pickup / flat fee / quoted later, served cities) | done | tests + HTTP smoke test |
| Payment credentials encrypted (AES-256-GCM, per-tenant AAD), owner only, never returned or logged | done | tests + HTTP smoke test (ciphertext and audit checked in the DB) |
| Cart (browser), server re-pricing, checkout transaction with snapshots, reservations, PRICE_CHANGED, honeypot, Origin check, rate limits | done | tests + HTTP smoke test |
| WhatsApp orders (`wa.me` summary), seller confirm / fee / paid / ship / complete / cancel / refund record / attention | done | tests + HTTP smoke test |
| Online payments: Midtrans Snap and Xendit Invoice adapters, per-tenant webhooks, signature/token verification, idempotency, late and mismatched payments | done | tests with a fake HTTP client; webhook endpoint in the HTTP smoke test; **not run against real sandboxes (no keys)** |
| Expiry worker (`npm run worker`) | done | tests + `--once` in the HTTP smoke test |
| Buyer status page `/pesanan/<token>` (noindex, no-referrer, tenant-bound) | done | tests + HTTP smoke test |
| Storefront cart UI, add-to-cart, header badge; dashboard *Pesanan* and *Penjualan* pages | done | build + pages 200 over HTTP; **not visually verified in a browser** |

## Phase 7 — Production readiness ✅ (local; not deployed to a VPS)
| Item | State | Verified by |
|---|---|---|
| Migration `20261221000000_production_readiness` (hostname unique per tenant + one ACTIVE row per hostname, `worker_heartbeats`, purge-aware append-only trigger) | done | applied locally (Docker) + test DB; `migrate diff` empty |
| Platform admin (`/admin`, `/api/v1/admin/*`): usage, tenants (search, detail, suspend, reactivate, plan change, purge), users (disable/enable), plans (create, edit entitlements), audit log; SUPER_ADMIN vs SUPPORT (read-only); non-admins get 404 | done | tests; build; HTTP smoke test (unauthenticated API → 401); **UI not visually verified in a browser** |
| `npm run platform-admin` (grant / revoke / list, audited) | done | run locally |
| Entitlements enforced: `maxStaff`, `onlinePayments` (settings, credentials, checkout channels), `customDomain` (add, verify, make primary) | done | tests |
| Custom domains: add, TXT ownership verification, DNS guidance (CNAME/A), routing check, primary switch, removal (platform subdomain becomes primary again), background re-check, FAILED after 7 days, cross-tenant claim protection, TLS gate | done | tests with a fake DNS resolver; dry-run of `npm run domain-certs`; **real DNS and Let's Encrypt not exercised** |
| Account deletion (password, sole-owner refusal, audit kept), dashboard *Akun* page | done | tests |
| Tenant business overview (30-day sales vs previous period, open orders, best sellers, low stock) | done | tests |
| Tenant purge (suspended first, exact slug, all tenant rows incl. append-only ledgers, media objects, audit kept) | done | tests |
| Security headers (CSP, frame, nosniff, referrer, permissions, COOP, HSTS on https) | done | HTTP smoke test against `next start` |
| Error handling: `error.tsx`, `global-error.tsx`, storefront error page, `onRequestError` JSON logging with digest | done | build |
| Health: `/api/health` (liveness), `/api/health/ready` (DB, storage, job heartbeats) | done | tests + HTTP smoke test |
| Worker heartbeats, retention job (expired sessions after 30 days, old rate-limit buckets) | done | tests + `npm run worker -- --once` |
| S3-compatible storage driver (R2/S3/MinIO/SeaweedFS), `npm run storage:check` | done | `storage:check` against SeaweedFS in Docker and against the local driver |
| PM2 `ecosystem.config.cjs` (web cluster + worker) | written | config loads; **PM2 not run (no VPS)** |
| Nginx `deploy/nginx/umkm-platform.conf` (app host, wildcard, custom-domain catch-all by SNI, ACME webroot, internal paths blocked) | done | `nginx -t` and a TLS/SNI test in an nginx 1.29 container with self-signed certificates |
| `scripts/domain-certs.ts` + `deploy/certbot/deploy-hook.sh` | written | dry-run against the local DB; **certbot not run** |
| Backups: `scripts/backup.sh` / `scripts/restore.sh` | done | backup → restore into a scratch database in the PostgreSQL container: 44 tables with identical row counts, 37 RLS policies, triggers and grants restored; restore refuses a non-empty target |
| Full test suite (12 files, 133 tests), `tsc`, `eslint`, `next build` | done | tests, tsc and eslint last run 2026-12-21; build 2026-12-20 |

## Known limitations
* Adding a team member requires the person to already have an account; there
  is no email invitation (no email provider).
* No email verification or password reset yet (same reason).
* Dashboard shows times in WIB for every tenant; the storefront labels opening
  hours with the tenant's own time zone.
* Uploaded media that is no longer referenced is not cleaned up yet.
* Stock pickers load at most 2000 tracked variants; stock counts include at
  most 2000 lines per request.
* Midtrans and Xendit integrations follow the providers' public documentation
  but were **not exercised against their sandboxes** (no keys). Verify with
  sandbox keys before going live: one payment, one expiry, the notification
  URL configured in each provider dashboard.
* Refunds are recorded manually; no provider refund or invoice-cancel API is
  called. A cancelled online order whose payment page is still open can be
  paid afterwards; the webhook then flags it for a refund.
* Shipping fees are flat per method; no courier rate or tracking API.
* No order notifications to the seller or buyer (no email provider; WhatsApp
  is a `wa.me` link the buyer sends).
* Checkouts of one tenant are serialized by the order-number counter (gap-free
  numbering); fine for UMKM volumes, a limit for flash sales.
* No discounts, vouchers, taxes or invoices/receipts as documents.
* Without Nginx setting `X-Real-IP`, the storefront rate limits share one
  bucket per tenant (all buyers count together).
* Without Nginx in front, rate limits by IP share one bucket.
* Website editor has no draft preview: changes are visible only after
  publishing (restore from history undoes a bad publish).
* The storefront cache is per Next.js process; with several PM2 workers,
  other workers may serve data up to a few minutes old (see
  website-engine.md → Caching).
* Storefront images have no responsive `srcset` variants; sitemaps are not
  split above 50,000 URLs; no Search Console integration.
* `pg` prints "Calling client.query() when the client is already executing a
  query is deprecated". Our own code no longer issues parallel queries inside
  a transaction: the `Promise.all` pattern was made sequential on 2026-12-20.
  The remaining warnings come from Prisma 7.10's query interpreter, which runs
  sub-queries of a single call (e.g. `include` of relations) concurrently on
  the transaction's connection. `pg` 8 queues them, so results are correct.
  Before upgrading to `pg` 9, check that the Prisma release in use serializes
  them (7.10.1 is the latest stable; no fix released yet).

* Not deployed: PM2, Nginx on a real host, certbot, DNS for custom domains
  and off-site backup copies are configured and partly tested in containers,
  but nothing ran on a VPS yet. Follow deployment.md → "First deployment
  checklist" and tick each step there.
* Custom-domain certificates are issued by a cron job (`npm run domain-certs`,
  every 15 minutes suggested): HTTPS on a newly verified domain starts working
  only after the next run. Nginx loads these certificates per handshake, so
  the key must be group-readable (deploy hook) — verified in a container.
* The CSP allows inline scripts (`'unsafe-inline'`): Next.js inline
  bootstrap scripts need either that or per-request nonces, and nonces
  disable Partial Prerendering / caching of every page (security.md → CSP).
* Unauthenticated visitors of `/admin` are redirected to sign in, but the
  page's static `<title>` is part of the prerendered shell, so the area's
  existence is visible; no data or navigation is sent.
* Readiness reports stale worker jobs but stays 200 when only the worker is
  down (restarting web instances would not fix it); alert on `jobs[].stale`.
* Logs are JSON lines on stdout/stderr (PM2 log files). No log shipping,
  metrics backend or alerting service is set up.
* Media on object storage is not backed up by `backup.sh`; enable bucket
  versioning or provider replication.
* `npm audit` reports 3 high findings in `effect`, a dependency of the
  Prisma CLI (development tooling, not loaded by the running app); no fixed
  version is available yet.
* Removing a member's or tenant's personal data in other tables follows the
  rules in security.md → Data retention; buyer (customer) records are kept
  until the tenant deletes them or the tenant is purged.

## Open decisions (need product input)
1. **Product name / platform domain.** UI uses a configurable placeholder
   ("Platform UMKM", `NEXT_PUBLIC_PLATFORM_NAME`).
2. **Plans and pricing.** Only a free plan with no limits exists.
3. **Email provider** (verification, password reset, invitations, order notifications).
4. **Shipping provider** for cost calculation (e.g. RajaOngkir, Biteship) — Phase 6.
5. **Custom-domain TLS approach** — implemented with certbot (HTTP-01) + Nginx SNI lookup; Caddy on-demand TLS remains an alternative (the `/api/v1/internal/tls-allowed` gate is ready for it).
6. **Object storage** — both drivers exist; choose local disk (single VPS) or Cloudflare R2 before launch.
7. **Whether WhatsApp orders need the WhatsApp Business API** or a `wa.me`
   deep link with an order reference is sufficient (the spec describes the latter).
