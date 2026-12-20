# API reference (v1)

Base path `/api/v1`, served only on the app host. JSON in and out.

* Success: `2xx` with `{ "data": … }`.
* Failure: `{ "error": { "code", "message", "details"? } }`. `message` is
  user-facing Indonesian. Codes: `VALIDATION_FAILED` 422 (with
  `details.fields`), `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404,
  `CONFLICT` 409 (optionally `details.field`), `TENANT_SUSPENDED` 423,
  `RATE_LIMITED` 429 (+ `Retry-After`), `CSRF_REJECTED` 403,
  `INSUFFICIENT_STOCK` 409, `UPSTREAM_FAILED` 502 (payment provider refused or
  unreachable), `INTERNAL` 500.
* Auth: HTTP-only cookies `umkm_at` (access JWT, 15 min, path `/`) and
  `umkm_rt` (refresh, path `/api/v1/auth`). Both `SameSite=Lax`; `Secure` when
  `APP_ORIGIN` is https.
* CSRF: `POST/PUT/PATCH/DELETE` require `Origin` equal to `APP_ORIGIN` (or, if no
  Origin, `Sec-Fetch-Site: same-origin`).

## Auth

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/auth/register` | `{ name, email, password }` | 201, sets cookies. 10/hour per IP. 409 if email exists. |
| POST | `/auth/login` | `{ email, password }` | Sets cookies. 10/15 min per email, 50/15 min per IP. |
| POST | `/auth/refresh` | — | Rotates refresh token. Reuse of a used token revokes the session. |
| GET | `/auth/refresh?next=/path` | — | Navigation variant: 303 back to `next` (same-origin paths only) or to `/login`. |
| POST | `/auth/logout` | — | Revokes the session immediately and clears cookies. |

## Tenants

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/tenants` | signed in | Businesses the user belongs to. |
| POST | `/tenants` | signed in | `{ businessName, slug }` → 201 `{ tenant: { id, slug } }`. Creates owner membership, profile, primary platform subdomain, default plan. 5/hour per user. |
| GET | `/tenants/slug-availability?slug=` | signed in | `{ slug, valid, available }` |
| GET | `/tenants/{tenantId}/members` | members.manage | |
| POST | `/tenants/{tenantId}/members` | members.manage | `{ email, role: ADMIN\|STAFF, permissions[] }`. User must already have an account. |
| PATCH | `/tenants/{tenantId}/members/{memberId}` | members.manage | `{ role, permissions[] }` |
| DELETE | `/tenants/{tenantId}/members/{memberId}` | members.manage | |

Role-assignment rules are in [authorization.md](authorization.md). A
`tenantId` the caller is not a member of returns 404.

## Business data (Phase 4)

All under `/tenants/{tenantId}`. Ids in paths that are malformed or belong to
another tenant return 404. List endpoints take `?page=` (25 per page) and
return `{ rows, total, page, pageCount }`. `PUT` replaces the whole editable
state; omitted optional fields are cleared. Amounts are whole rupiah integers.

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET / PUT | `/business-profile` | any member / business.update | Name, category, contacts (phones normalized to `62…`), address, coordinates, opening hours, social links (https only), service areas, time zone, logo/cover media ids |
| POST | `/media` | products.create/update, business.update or website.update | multipart `file`; JPG/PNG/WebP/AVIF/GIF ≤ 8 MB; decoded and re-encoded to WebP (max 2000 px, metadata stripped). 60 uploads/10 min per user. Served at `/media/t/{tenantId}/{id}.webp` |
| GET / POST | `/categories` | products.view / products.create | |
| PATCH / DELETE | `/categories/{id}` | products.update / products.delete | slug change writes a redirect; delete uncategorizes products |
| GET / POST | `/products` | products.view / products.create | list: `q` (name/SKU), `status`, `categoryId`. Body: type, status, name, slug?, summary, description, categoryId, trackInventory, seoTitle, seoDescription, variants[1–100] {id?, title, sku, price, compareAtPrice, weightGrams}, attributes[], images[{mediaId, alt}] |
| GET / PUT / DELETE | `/products/{id}` | products.view / update / delete | soft delete; 409 while stock is held; SKU conflicts 409 |
| GET / POST | `/customers` | customers.view / customers.manage | `q` matches name, email, phone (0812… or 62812…); phone unique per tenant |
| GET / PUT / DELETE | `/customers/{id}` | customers.view / manage | soft delete |
| GET / POST | `/warehouses` | inventory.view, warehouses.manage or purchasing.manage / warehouses.manage | `?active=1`; first warehouse becomes default |
| PUT | `/warehouses/{id}` | warehouses.manage | |
| GET | `/inventory/stock` | inventory.view | `q`, `warehouseId` → on hand, reserved, available per variant |
| GET | `/inventory/variants` | inventory.view or purchasing.manage | tracked variants for pickers |
| POST | `/inventory/adjustments` | inventory.adjust | `{ warehouseId, variantId, quantity (±, ≠0), reason }` |
| GET | `/inventory/movements` | inventory.view | ledger; `warehouseId`, `variantId` |
| GET / POST | `/inventory/transfers` | inventory.view / inventory.transfer | `{ fromWarehouseId, toWarehouseId, note, lines[{variantId, quantity}] }` |
| GET / POST | `/inventory/counts` | inventory.view / inventory.adjust | start: `{ warehouseId, note, variantIds? }` |
| GET | `/inventory/counts/{id}` | inventory.view | |
| PUT | `/inventory/counts/{id}/lines` | inventory.adjust | `{ lines[{variantId, countedQuantity|null}] }`, drafts only |
| POST | `/inventory/counts/{id}/post`, `/cancel` | inventory.adjust | |
| GET / POST | `/suppliers` | purchasing.manage | |
| PUT / DELETE | `/suppliers/{id}` | purchasing.manage | delete refused when purchase history exists |
| GET / POST | `/purchase-orders` | purchasing.manage | `status` filter; body: supplierId, warehouseId, expectedAt (YYYY-MM-DD), note, lines[{variantId, quantityOrdered, unitCost}] |
| GET / PUT | `/purchase-orders/{id}` | purchasing.manage | PUT for drafts only |
| POST | `/purchase-orders/{id}/status` | purchasing.manage | `{ status: ORDERED|CANCELLED }` |
| POST | `/purchase-orders/{id}/receive` | purchasing.manage + inventory.adjust | `{ lines[{lineId, quantity}] }` |

Stock rules and error cases: [inventory-lifecycle.md](inventory-lifecycle.md).
`INSUFFICIENT_STOCK` (409) carries `details { variantId, available, requested }`.

## Website & SEO (Phase 5)

All under `/tenants/{tenantId}`. Any successful non-GET request under a
tenant path also expires that tenant's storefront cache
([website-engine.md](website-engine.md#caching)).

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/website` | website.update | Draft, template info, published revision summary, `hasUnpublishedChanges`, available upgrade, `llmsTxtEnabled`. Created with starter content on first access |
| PUT | `/website` | website.update | `{ templateKey, templateVersion, content }` replaces the draft. Content is validated against that release; 422 `VALIDATION_FAILED` with `details.issues[{path, message}]`. Media and category ids must belong to the tenant |
| POST | `/website/publish` | website.publish | 201 `{ revision: { number } }`; re-validates the draft |
| GET | `/website/revisions` | website.update | last 50, newest first, with `isLive` |
| POST | `/website/revisions/{id}/restore` | website.update | copies the revision into the draft (not published) |
| PUT | `/website/settings` | seo.manage | `{ llmsTxtEnabled }` |
| GET | `/seo/checklist` | seo.manage | `{ checks[{id, group, status: pass|warn|fail, title, detail, items?, count?, fix?}], siteUrl, llmsTxtEnabled, published }` — no score |

Public storefront (on tenant hosts, not under `/api`): `/`, `/produk`
(`?halaman=`), `/produk/{slug}`, `/kategori/{slug}`, `/kontak`, `/{page}`,
`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/media/…`.

## Commerce (Phase 6)

All under `/tenants/{tenantId}`. Lifecycle and rules:
[commerce-lifecycle.md](commerce-lifecycle.md).

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET / PUT | `/commerce-settings` | business.update | `{ checkoutEnabled, whatsappEnabled, onlineProvider: MIDTRANS|XENDIT|null, whatsappHoldHours 1–168, paymentWindowMinutes 15–1440, checkoutNote }`. GET also returns `credentials[{provider, mode, hint, webhookUrl}]` (never secrets), `hasWhatsappNumber`, `defaultWarehouse`. 422 when no channel is usable |
| GET / POST | `/shipping-methods` | business.update | `{ name, kind: PICKUP|DELIVERY, fee: int|null, description, areas[], position, isActive }`; PICKUP is always fee 0 |
| PUT / DELETE | `/shipping-methods/{id}` | business.update | orders keep their own snapshot |
| PUT | `/payment-credentials` | payments.manage (owner) | `{ provider: "MIDTRANS", mode, secrets: { serverKey } }` or `{ provider: "XENDIT", mode, secrets: { secretKey, callbackToken } }`; stored encrypted |
| DELETE | `/payment-credentials/{midtrans|xendit}` | payments.manage | 409 while that provider is the active one |
| GET | `/orders` | orders.view | `page`, `q` (number, name, phone in any format), `status`, `attention=1`; returns `attentionCount` |
| GET | `/orders/{id}` | orders.view | items, events (with actor), payment attempts, `actions` the caller may take now |
| POST | `/orders/{id}/shipping-fee` | orders.confirm | `{ fee }` — WhatsApp delivery orders while PENDING |
| POST | `/orders/{id}/confirm` | orders.confirm | WhatsApp only; commits held stock |
| POST | `/orders/{id}/mark-paid` | orders.confirm | WhatsApp only, after confirmation |
| POST | `/orders/{id}/ship` | orders.fulfill | `{ courier, trackingNumber? }` — delivery orders |
| POST | `/orders/{id}/complete` | orders.fulfill | |
| POST | `/orders/{id}/cancel` | orders.cancel | `{ reason, restock }` |
| POST | `/orders/{id}/refund` | orders.refund | records a refund made outside the platform |
| POST | `/orders/{id}/clear-attention` | orders.confirm | `{ note }` |

Order actions return `{ order }` (the detail view). Invalid transitions → 409.

### Payment webhooks (provider → app host)

`POST /api/v1/webhooks/midtrans/{tenantId}` and `/webhooks/xendit/{tenantId}`.
Not subject to the browser CSRF check; authenticated by the Midtrans
signature or the Xendit `x-callback-token`, verified with that tenant's
credential. 200 `{ outcome: processed|duplicate|ignored|unknown_payment|amount_mismatch }`,
401 invalid signature/token, 404 unknown tenant or no credential, 422 malformed
body (max 64 KiB).

### Storefront API (tenant hosts)

Served on the store's own host, not under `/api/v1`. `Origin` must be the
store host (403 otherwise).

| Method | Path | Notes |
|---|---|---|
| POST | `/api/toko/keranjang` | `{ lines[{variantId, quantity}] }` (≤ 50 lines, qty ≤ 999) → re-priced `lines`, `unavailable[]`, `subtotal`, `needsShipping`, `shippingOptions`, `channels`, `checkoutNote`. 120/min per IP |
| POST | `/api/toko/checkout` | `{ lines, channel, customer{name, phone, email}, shippingMethodId, address{line, city, province, postalCode}|null, note, expectedTotal, website (honeypot, empty) }` → 201 `{ order: { number, statusUrl, whatsappUrl, paymentUrl } }`. 409 `PRICE_CHANGED` (`details.total`) / `UNAVAILABLE` (`details.unavailable`) / `INSUFFICIENT_STOCK`; 502 `UPSTREAM_FAILED`. 10 per 10 min per IP |
| POST | `/api/toko/pesanan/{token}/bayar` | new payment attempt for an open online order → `{ paymentUrl }`. 10 per 10 min |

Pages: `/keranjang` (cart + checkout, noindex), `/pesanan/{token}` (status, noindex).

## Phase 7

### Domains (tenant, permission `domains.manage`)
| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/tenants/:tenantId/domains` | — | `{ domains[], targets: { cname, a[] } }`. Pending custom domains carry `txt: { name, value }` to publish. |
| POST | `/tenants/:tenantId/domains` | `{ hostname }` | 201 `{ domain }` (PENDING_VERIFICATION). URL-ish input is normalized; platform hosts, IPs and special-use TLDs → 422; already listed → 409; plan without custom domains → 403 `details.reason = PLAN_FEATURE`; max 5 per tenant. |
| POST | `/tenants/:tenantId/domains/:domainId/verify` | — | Looks up the TXT record now. `{ domain, routing: { ok, configured, found } }`; the domain becomes ACTIVE, stays pending with `lastCheckError`, or FAILED when the hostname is active for another tenant. 20 per tenant / 10 min. |
| POST | `/tenants/:tenantId/domains/:domainId/primary` | — | ACTIVE domains only (409 otherwise). Canonical URLs, sitemap and redirects follow it. |
| DELETE | `/tenants/:tenantId/domains/:domainId` | — | Custom domains only; removing the primary makes the platform subdomain primary again. |

### Account
| Method | Path | Body | Notes |
|---|---|---|---|
| DELETE | `/account` | `{ password }` | Deletes the signed-in user, clears cookies. Wrong password 422; sole owner of a business 409 `details.reason = SOLE_OWNER`; platform admins 409. 5 / 15 min per user. |

### Platform admin (`/api/v1/admin`)
Signed-in users without a `platform_admins` row get **404**; `SUPPORT`
admins get 403 on every change. Lists and details are server-rendered pages
under `/admin`; the API carries the actions.

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/admin/tenants/:tenantId/suspend` | `{ reason }` | Storefront 404 and dashboard/API `TENANT_SUSPENDED` from the next request. Already suspended → 409. |
| POST | `/admin/tenants/:tenantId/reactivate` | — | |
| PUT | `/admin/tenants/:tenantId/plan` | `{ planId }` | Active plans only. Usage above the new limits is kept; creating more is refused. |
| DELETE | `/admin/tenants/:tenantId` | `{ confirmSlug }` | Permanent purge; tenant must be suspended (409) and `confirmSlug` equal its slug (422). `{ rows, images }`. |
| PUT | `/admin/users/:userId/status` | `{ status: "ACTIVE"\|"DISABLED", reason }` | Disabling revokes all sessions. Not for oneself or other admins. |
| GET | `/admin/plans` | — | Plans with tenant counts and `isDefault`. |
| POST | `/admin/plans` | `{ code, name, priceMonthly, isActive, entitlements }` | Code taken → 409. |
| PUT | `/admin/plans/:planId` | `{ name, priceMonthly, isActive, entitlements }` | The default plan cannot be deactivated. |

`entitlements` = `{ maxProducts, maxStaff, maxWarehouses (number or null = unlimited), customDomain, onlinePayments (boolean) }`.

### Operations (not under `/api/v1`, no authentication)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | Liveness: `{ status: "ok" }`. |
| GET | `/api/health/ready` | 200 / 503; `{ status, checks: { database, storage }, jobs[] }` — see deployment.md → Monitoring. |
| GET | `/api/v1/internal/tls-allowed?domain=<host>` | 200 if a certificate may be issued for the host (app host, ACTIVE domain of an ACTIVE tenant), else 404. For an on-demand TLS "ask" hook on the same machine; Nginx blocks `/api/v1/internal/` from outside. |
