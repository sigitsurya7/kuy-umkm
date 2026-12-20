# Database design

PostgreSQL, shared schema, tenant-scoped rows. Prisma schema:
`prisma/schema.prisma`. Hand-written SQL (RLS, roles, partial indexes,
CHECKs, triggers) lives in the migration files after the generated DDL.

Conventions: UUIDv7 ids; `snake_case` tables/columns; `timestamptz(3)`;
money as integer rupiah (`bigint` for order totals); every tenant-owned table
has `tenant_id`, an RLS policy, and `UNIQUE (tenant_id, id)` for composite
foreign keys. The database is created with `UTF8` encoding and `C` collation
(locale-independent sorting; Indonesian-aware sorting can be added per column
with ICU collations if needed).

## Implemented (migration `20261220001451_foundation`)

```mermaid
erDiagram
  users ||--o{ auth_sessions : has
  auth_sessions ||--o{ refresh_tokens : rotates
  users ||--o| platform_admins : "may be"
  users ||--o{ tenant_members : joins
  tenants ||--o{ tenant_members : has
  tenants ||--|| business_profiles : "canonical identity"
  tenants ||--o{ tenant_domains : "served on"
  tenants ||--|| tenant_subscriptions : "subscribes"
  plans ||--o{ tenant_subscriptions : ""
  tenants ||--o{ audit_logs : "records (tenant_id nullable)"
```

| Table | Notes |
|---|---|
| users | email normalized (CHECK `email = lower(btrim(email))`), Argon2id hash |
| auth_sessions | one per login; absolute expiry 90 days; `revoked_at` on logout / token reuse |
| refresh_tokens | SHA-256 hash only; `used_at` set on rotation (claimed by conditional UPDATE) |
| platform_admins | separate platform identity |
| tenants | `slug` CHECK-constrained; `status` ACTIVE/SUSPENDED |
| tenant_members | `UNIQUE (tenant_id, user_id)`; STAFF-only grants (CHECK) |
| business_profiles | canonical NAP + description, hours, social links, service areas (JSON validated by Zod) |
| tenant_domains | normalized hostname (CHECK); partial unique index: one primary per tenant; CHECK primary ⇒ ACTIVE. Uniqueness changed in Phase 7 (below) |
| plans / tenant_subscriptions | one current subscription per tenant |
| audit_logs | append-only via trigger (applies to every role) |
| rate_limit_buckets | fixed-window counters |

## Implemented (migration `20261220005140_catalog_inventory`)

Tables: media_assets, product_categories, products, product_variants,
product_attributes, product_images, url_redirects, customers, warehouses,
inventory_balances, stock_movements, stock_reservations, stock_transfers (+lines),
stock_counts (+lines), suppliers, purchase_orders (+lines), tenant_counters.
`business_profiles` gained `logo_media_id`, `cover_media_id`, `timezone`
(the URL columns were dropped).

* Every table: `tenant_id`, RLS enabled + forced with the `tenant_isolation`
  policy, composite FKs `(tenant_id, x_id)` with `ON DELETE RESTRICT` across
  tenant-owned rows. Grants are per table and minimal (e.g. the ledger and
  transfers are SELECT/INSERT only).
* Constraints: slug formats; one live product per slug
  (`products_tenant_slug_live`, partial); SKU unique per tenant among active
  variants, case-insensitive; prices ≥ 0 and compare-at > price; services never
  track inventory; customer phone format `62…` and unique among live
  customers; one default warehouse per tenant; `0 <= reserved <= on_hand`;
  non-zero movements; positive reservation/transfer/PO quantities; received ≤
  ordered; transfer warehouses differ.
* `stock_movements` rejects UPDATE/DELETE via trigger for every role.

Differences from the earlier design: customers moved here from Phase 6
(needed by the dashboard now); category nesting/publication and variant
`options` JSON were left out until a template needs them; movement kind
`OPNAME` is named `COUNT`. See [inventory-lifecycle.md](inventory-lifecycle.md).

## Implemented (migration `20261220013531_website_seo`)

* `websites` — PK `tenant_id`; `template_key`, `template_version` (semver
  CHECK), `draft` jsonb, `draft_updated_at`, `published_revision_id`
  (composite FK `(tenant_id, published_revision_id)` → revisions, RESTRICT),
  `published_page_slugs text[]` (lets the proxy answer 404 for unknown pages
  without parsing JSON), `llms_txt_enabled`. CHECK: no published page slugs
  without a published revision.
* `website_revisions` — `(tenant_id, number)` unique, number > 0,
  `template_key`/`template_version`, `content` jsonb, `published_by_user_id`,
  `created_at`. Append-only: UPDATE/DELETE rejected by trigger
  (`reject_row_mutation`); the app role has SELECT/INSERT only.
* Both tables: RLS enabled and forced, `tenant_isolation` policy.
* Template releases are code, not tables (see
  [website-engine.md](website-engine.md#model)); `seo_settings` was folded
  into `websites.llms_txt_enabled` (the only setting that exists).
* Deleting a tenant cascades into append-only tables (`stock_movements`,
  `website_revisions`) and is therefore rejected by their triggers; tenant
  deletion is the platform purge (Phase 7, below).

## Implemented (migrations `20261220021337_commerce`, `20261220150000_webhook_event_key_per_tenant`)

```mermaid
erDiagram
  tenants ||--o| commerce_settings : configures
  tenants ||--o{ payment_credentials : "encrypted keys"
  tenants ||--o{ shipping_methods : offers
  customers ||--o{ orders : places
  orders ||--o{ order_items : "snapshot lines"
  orders ||--o{ order_events : timeline
  orders ||--o{ payments : attempts
  payments ||--o{ payment_webhook_events : "verified notifications"
  product_variants ||--o{ order_items : "RESTRICT"
```

| Table | Notes |
|---|---|
| commerce_settings | PK `tenant_id`; CHECK hold hours 1–168, payment window 15–1440 minutes |
| payment_credentials | `UNIQUE (tenant_id, provider)`; AES-256-GCM `ciphertext`/`iv`/`auth_tag`, `key_version`, last-4 `hint`; AAD = tenant + provider |
| shipping_methods | CHECK fee ≥ 0, PICKUP ⇒ fee 0; `areas text[]` (lower-cased cities) |
| orders | `UNIQUE (tenant_id, number)`, `access_token_hash` unique (SHA-256 of the buyer token); customer + shipping snapshot; CHECKs: `total = subtotal + coalesce(shipping_fee, 0)`, phone `^62\d{7,13}$`, online orders with delivery have a known fee, PENDING ⇒ `expires_at` set; FK `(tenant_id, customer_id)` RESTRICT |
| order_items | snapshot (product name, variant title, SKU, unit price, type, tracks_inventory); CHECK `line_total = unit_price × quantity`; FK to the variant RESTRICT (variants are soft-deleted, never removed); **append-only** trigger |
| order_events | buyer/seller timeline with actor; **append-only** |
| payments | attempt per provider call; CHECK amount > 0; partial unique `(provider, provider_reference)` |
| payment_webhook_events | `UNIQUE (tenant_id, provider, event_key)`: idempotency key, per tenant because RLS hides other tenants' rows; outcome + raw payload; **append-only** |

RLS (`tenant_isolation`) is enabled and forced on all eight tables. Grants:
`commerce_settings`, `orders`, `payments` SELECT/INSERT/UPDATE;
`payment_credentials`, `shipping_methods` also DELETE; `order_items`,
`order_events`, `payment_webhook_events` SELECT/INSERT only. Stock for orders
uses the Phase 4 ledger (`stock_reservations` / `stock_movements` with
`reference_type = 'order'`). Not built: `customer_addresses` (the order keeps
its own address snapshot), `refunds` / `shipments` tables (refund and shipping
are fields + events on the order).

## Implemented (migration `20261221000000_production_readiness`)

* `tenant_domains`: the global unique hostname became **unique per tenant**
  (`(tenant_id, hostname)`) plus a partial unique index
  `tenant_domains_active_hostname` on `hostname WHERE status = 'ACTIVE'`.
  Several tenants may hold pending claims for one hostname, only one may have
  it active; lookups by host filter `status = 'ACTIVE'`. Index on `hostname`.
* `worker_heartbeats` (`name` pk, `last_started_at`, `last_finished_at`,
  `last_error`, `last_result` jsonb): platform-level, no tenant column;
  `umkm_app` has no access, `umkm_system` SELECT/INSERT/UPDATE.
* `reject_row_mutation()` (append-only trigger function of stock movements,
  website revisions, order items, order events and webhook events) now
  allows `DELETE` of rows whose `tenant_id` equals the transaction-local
  setting `app.purge_tenant_id`. Only `platform/purge.service.ts` sets it,
  inside the purge transaction; `UPDATE` is still always rejected. The purge
  deletes child tables first in a fixed order, then the tenant. Audit log rows
  have no foreign key to tenants and keep their own trigger
  (`audit_logs_append_only`), which the purge setting does not affect: they
  are kept.

No change to RLS policies or grants of existing tables.

## Target model for later phases (design for review)

Not yet migrated. Each block becomes its own migration in its phase.

### Catalog (Phase 4) — original design, now implemented as above
* `product_categories (tenant_id, id, parent_id, name, slug, description, position, is_published)` — `UNIQUE (tenant_id, slug)`.
* `products (tenant_id, id, type PHYSICAL|SERVICE|DIGITAL, name, slug, summary, description, status DRAFT|PUBLISHED|ARCHIVED, category_id, track_inventory, seo_title, seo_description, deleted_at)` — `UNIQUE (tenant_id, slug)`; FK `(tenant_id, category_id)`.
* `product_variants (tenant_id, id, product_id, sku, title, options jsonb, price, compare_at_price, weight_grams, position, is_active)` — `UNIQUE (tenant_id, sku)`; price on variant, every product has ≥1 variant.
* `product_attributes (tenant_id, product_id, name, value, position)` — specifications shown on the page and in Product JSON-LD.
* `product_images (tenant_id, id, product_id, object_key, alt, width, height, position)`.
* `url_redirects (tenant_id, from_path, to_path, status 301|302)` — written automatically when a slug changes.

### Inventory (Phase 4)
* `warehouses (tenant_id, id, code, name, address, is_active)`.
* `inventory_balances (tenant_id, warehouse_id, variant_id, on_hand, reserved)` — PK of the three; CHECK `reserved >= 0 AND on_hand >= 0`; available = on_hand − reserved.
* `stock_movements (tenant_id, id, warehouse_id, variant_id, delta, kind RECEIPT|ADJUSTMENT|TRANSFER_OUT|TRANSFER_IN|SALE|RETURN|OPNAME, reference_type, reference_id, note, actor_user_id, created_at)` — append-only trigger.
* `stock_reservations (tenant_id, id, order_id, variant_id, warehouse_id, quantity, status ACTIVE|CONSUMED|RELEASED|EXPIRED, expires_at)`.
* `stock_transfers` + lines, `stock_counts` (opname) + lines, `suppliers`, `purchase_orders` + lines (receiving a PO line writes RECEIPT movements).

### Commerce, payment, shipping (Phase 6) — original design; implemented as above with the differences listed there
* `customers` already exists (Phase 4); `customer_addresses` added with checkout.
* `orders (tenant_id, id, number, channel WHATSAPP|ONLINE, status, payment_status, fulfillment_status, customer snapshot, shipping address snapshot, subtotal, shipping_cost, discount_total, total, placed_at, cancelled_at)` — `UNIQUE (tenant_id, number)`; per-tenant number sequence table.
* `order_items (tenant_id, order_id, variant_id NULL, product_type, name, variant_title, sku, unit_price, quantity, line_total)` — snapshot; `variant_id` ON DELETE SET NULL.
* `order_events` — status history.
* `payments (tenant_id, id, order_id, provider, provider_reference, amount, status, expires_at)`; `payment_webhook_events (provider, provider_event_id UNIQUE, payload, processed_at)` — idempotency.
* `refunds`, `shipments`.
* `integration_credentials (tenant_id, provider, ciphertext, iv, tag, key_version)` — AES-256-GCM with `DATA_ENCRYPTION_KEY`.

### Website, templates, SEO (Phase 5) — implemented as above
* Still planned: `search_console_connections` (encrypted OAuth tokens), if Search Console is connected later.

## Open questions

* Per-tenant time zone: resolved — `business_profiles.timezone` (WIB/WITA/WIT).
* Order number format (e.g. `INV-2026-000123`) is a business decision.
