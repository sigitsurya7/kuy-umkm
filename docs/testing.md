# Testing

```
npm test            # all tests (vitest)
npm run typecheck   # next typegen + tsc --noEmit (strict)
npm run lint
npm run build
```

## Integration tests use real PostgreSQL

`tests/global-setup.ts` starts an **ephemeral embedded PostgreSQL** cluster,
separate from the Docker database used for development
(UTF8, temp directory, random port), configures the runtime roles, applies
the real migrations with `prisma migrate deploy`, and seeds reference data.
Tests connect as `umkm_app` / `umkm_system` exactly like the application, so
RLS and grants are exercised. No Prisma mocks.

In CI with a PostgreSQL service, set `TEST_DATABASE_URL` to a superuser
connection on a throwaway database; the embedded cluster is then skipped.

## Coverage of the specification's mandatory scenarios

| # | Scenario | Status |
|---|---|---|
| 1 | Tenant A cannot access Tenant B's products | ✅ `catalog.test.ts` (read/update/delete by id, list, foreign category/media), HTTP smoke test |
| 2 | Tenant A cannot modify Tenant B's orders | ✅ `commerce.test.ts` (read, confirm, cancel, set fee by id → NOT_FOUND; list empty; buyer token bound to its tenant; foreign variants unbuyable), HTTP smoke test (dashboard API with foreign id, status page on another host → 404) |
| 3 | Unauthorized staff cannot perform restricted operations | ✅ `authorization.test.ts` |
| 4 | Concurrent checkout cannot oversell | ✅ `commerce.test.ts` (10 parallel checkouts × 2 against 15 in stock → exactly 7 orders, 14 reserved, the rest `INSUFFICIENT_STOCK` with no order written), `inventory.test.ts` (ledger level), HTTP smoke test |
| 5 | Duplicate payment webhook | ✅ `commerce.test.ts` (5 parallel + 1 later delivery of the same signed settlement → 1 processed, 5 duplicate, one SALE, one event row), HTTP smoke test (real endpoint: processed then duplicate) |
| 6 | Expired reservation releases inventory | ✅ `commerce.test.ts` (expiry job: overdue order EXPIRED, stock released, idempotent; late payment afterwards), `inventory.test.ts`, HTTP smoke test (`npm run worker -- --once`) |
| 7 | Unverified domain cannot publish a storefront | ✅ `storefront.test.ts` (unknown, PENDING, DISABLED domains, suspended tenant → no tenant), `domains.test.ts` (pending until the TXT token matches; FAILED claims never route; removed domains stop routing; no certificate for unverified hosts), `hostname.test.ts`, HTTP smoke test |
| 8 | Template updates do not break published sites | ✅ `website.test.ts` (release contracts pinned and frozen; revisions keep their release; drafts never change the live site; append-only revisions) |
| 9 | Product deletion keeps order history | ✅ `commerce.test.ts` (product deleted after the order: dashboard detail and buyer page keep name, variant, SKU, price; the product is no longer buyable) |
| 10 | Drafts not in sitemap | ✅ `storefront.test.ts` (draft/archived products, draft-only pages, empty categories, unpublished site), HTTP smoke test |
| 11 | Canonical URL uses correct tenant domain | ✅ `storefront.test.ts` (origin, sitemap, robots use the primary domain with a secondary present; secondary → 301), HTTP smoke test (`<link rel="canonical">` in `<head>`) |
| 12 | JSON-LD matches visible content | ✅ `storefront.test.ts` (no invented LocalBusiness/fields, availability from stock, no ratings, escaping), HTTP smoke test (price/SKU visible and in JSON-LD; FAQPage only on the page with the FAQ) |
| 13 | Storefront status codes | ✅ `storefront.test.ts` (router) and HTTP smoke test: 200, 301 (renamed slug, secondary host), 308 (trailing slash), 404 (unknown host, missing/draft product, unpublished site, unknown page) |
| 14 | Tenant cache isolation | ✅ HTTP smoke test (two tenants; updating A invalidates A only; B never shows A’s data) |

## Current results

12 files, 133 tests, all passing (`npm test`, ~50–110 s including cluster start; last run 2026-12-21).
Phase 7 files: `domains.test.ts` (7 tests, fake DNS via `setDnsForTests`):
hostname normalization and refusals, TXT verification → routing → primary
switch → removal with audit trail, pending-domain rules, two tenants claiming
one hostname (only the proven owner activates; a later proof elsewhere
fails), cross-tenant invisibility and RBAC, background re-check (activation
and FAILED after the window), plan without custom domains.
`platform.test.ts` (9 tests): admin context and SUPPORT read-only, suspend /
reactivate effects and admin audit, user disable revoking sessions, plan
change with `maxStaff` / `onlinePayments` enforcement and plan rules,
tenant purge (append-only ledgers deleted, audit kept, other tenant intact,
triggers still active), account deletion (sole owner refused), business
overview figures and periods, job heartbeats, readiness, session retention.
Outside vitest (Phase 7): backup → restore into a scratch database, Nginx
`nginx -t` and an SNI/TLS test in a container, `storage:check` against
SeaweedFS, `next start` smoke test of security headers, health endpoints, TLS
gate, admin API without a session (401) and a storefront host.
Phase 6 file: `commerce.test.ts` (21 tests): re-pricing, PRICE_CHANGED with no
write, honeypot, unknown variants, served areas, WhatsApp message and status
page, full seller lifecycle with ledger and audit, fee quoted later, cancel /
restock / refund, phone search, tests #2 #4 #6 #9, staff RBAC, credential
encryption with no secret in responses or audit, Snap request shape through a
fake HTTP client, provider failure → order cancelled and stock released, test
#5, forged / tampered / other-tenant notifications, amount mismatch, retry
after a failed attempt, late payment after expiry, Xendit callback token.
Note on test #4: checkouts of one tenant serialize on the order-number counter
row, so the parallel test proves the end result (no oversell, no partial
orders). Raw lock contention on stock rows is covered by the ledger test in
`inventory.test.ts`.
Phase 5 files: `website.test.ts` (release immutability, migration refusal,
validation, pinned revisions, append-only, restore, isolation, RBAC),
`storefront.test.ts` (routing, sitemap, canonical, JSON-LD, checklist).
Phase 4 files: `catalog.test.ts` (isolation, RBAC, slugs/redirects, SKU
conflicts, variant edits, soft delete, media validation, customers),
`inventory.test.ts` (adjust, transfer, concurrency, reserved stock, expiry,
deletion guards, append-only ledger, cross-tenant, RBAC, stock count,
purchase receiving), `business-profile.test.ts`.

## Manual HTTP smoke test (performed for Phase 3)

Against `next start` with the dev database: register → create tenant →
duplicate slug 409 → invalid input 422 → list members → second user gets 404
for the first tenant → add as STAFF → STAFF gets 403 on members → cross-site
Origin 403 → unknown storefront host 404 → `/site/*` on app host 404 →
malformed Host 404 → apex 308 to app → `?next=//evil` falls back to
`/dashboard` → refresh rotation → logout then 401. The unauthenticated
dashboard response contained no tenant data, only the redirect instruction.

Not verified: visual rendering of dashboard pages in a browser.

## HTTP smoke test (Phase 4)

66 checks against `next start` with the local database, all passing: real
JPEG upload 201 / fake PNG 422 / media served as `image/webp` / path traversal
404; profile update with phone normalization, `javascript:` link 422, another
tenant's media 422; category, product with image, SKU conflict 409,
cross-tenant product 404, malformed id 404, search; warehouses, duplicate
code 409, adjustment, negative stock 409, transfer, stock per warehouse,
ledger count, stock count post / re-post 409, delete with stock 409; supplier,
purchase order total, ordered, received → stock +20; customers, duplicate
phone 409, invalid phone 422; CSRF 403, no cookie 401; all 17 dashboard pages
200 for the owner, unknown product id renders 404, another user sees no data.

## HTTP smoke test (Phase 5)

99 checks against `next start` with the local database, all passing
(the Phase 4 smoke test was re-run: 66/66). Covered: before publish — home
200 with `noindex, nofollow` holding page, other paths 404, robots
`Disallow: /`, sitemap and llms.txt 404; draft validation (reserved slug,
unknown release, section not in release → 422; other tenant → 404); publish
→ revision 1; home canonical/title/description in `<head>`, CafeOrCoffeeShop
JSON-LD, WhatsApp link, no draft product; custom page with FAQPage JSON-LD
and visible FAQ; product page with Product JSON-LD, visible price and SKU,
breadcrumb, no rating; `/produk`, `/kontak`, category 200; draft/missing
product, deep path, `/site/*` 404 with branded page and `noindex`; spoofed
not-found header ignored; trailing slash 308; unknown host 404; sitemap
contents; robots open with `Sitemap:`; llms.txt; slug change → old URL 301
to the new one, sitemap updated immediately; tenant cache isolation and
invalidation; second publish, revision list, restore, foreign restore 404;
llms.txt off → 404; checklist without a score; dashboard *Website* and
*SEO & AI* pages 200 for the owner and without data for another user.

Not verified: visual rendering in a browser (dashboard editor and
storefront), and Google Rich Results Test (needs a public URL).
