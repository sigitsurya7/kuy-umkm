# Tenant isolation

Isolation is enforced at four layers. Each one alone would stop most mistakes;
together a single bug in one layer does not leak data.

## 1. Tenant context comes from membership, not from the request

`resolveTenantContext(userId, { id } | { slug })` loads the membership of the
authenticated user. The id/slug in the URL only selects *which* membership.
If the user is not a member the answer is `NOT_FOUND` — the same as for a
tenant that does not exist, so tenant ids cannot be probed. Suspended tenants
return `TENANT_SUSPENDED`.

Every tenant-scoped service function takes the resulting `TenantContext`
(frozen object) and calls `authorize(ctx, "<permission>")` first.

Public storefront requests get their tenant from the proxy
(`routeStorefrontRequest()`: verified ACTIVE domain → tenant), which rewrites
to `/site/<tenantId>/…`. That internal path is unreachable from outside: on
storefront hosts every path is prefixed by the proxy, and the app host
answers 404 for `/site/*`. Storefront loaders read through `withTenant()`
(RLS applies) and every cache entry is keyed and tagged by tenant id.

## 2. Explicit query scoping

Inside services every query on tenant data filters by `tenantId: ctx.tenantId`
and reads/writes go through `withTenant(ctx.tenantId, tx => …)`.

## 3. Row Level Security (database)

`withTenant()` opens a transaction on the `umkm_app` connection and runs
`set_config('app.tenant_id', <uuid>, true)` — transaction-local, so it cannot
leak to the next request using the same pooled connection (tested).

Policies (see `prisma/migrations/*_foundation/migration.sql`):

| Table | Policy for `umkm_app` |
|---|---|
| tenants | `id = app_current_tenant_id()` |
| tenant_members, business_profiles, tenant_domains, audit_logs | `tenant_id = app_current_tenant_id()` (USING and WITH CHECK) |
| tenant_subscriptions | read-only, same predicate |
| users | SELECT only, and only users who are members of the pinned tenant |
| plans | SELECT, no RLS (global catalogue) |
| auth_sessions, refresh_tokens, platform_admins, rate_limit_buckets | **no grant at all** |

`app_current_tenant_id()` returns NULL when nothing is pinned, so every policy
is false: the tenant role **fails closed** (tested: counts are 0).

RLS is `FORCE`d, so it also applies to the table owner. Superusers and the
`umkm_system` role (BYPASSRLS) are exempt by design.

**Adding a table.** `umkm_app` gets no default privileges. A new tenant-owned
table is invisible to it until its migration adds an explicit `GRANT`, `ENABLE`
+ `FORCE ROW LEVEL SECURITY`, and a `tenant_isolation` policy. `umkm_system`
gets privileges on new tables automatically (`ALTER DEFAULT PRIVILEGES`).

## 4. Composite keys for cross-tenant references

Tenant-owned tables expose `UNIQUE (tenant_id, id)`. Child tables (from
Phase 4: variants → products, order lines → orders, balances → warehouses)
reference parents with `FOREIGN KEY (tenant_id, parent_id) REFERENCES
parent (tenant_id, id)`. A row in tenant A therefore cannot point at a row in
tenant B even through the system role.

## The system role

`systemDb()` bypasses RLS. It is allowed only in:

* `identity/*` — users and sessions are platform-level;
* `tenancy/tenant-context.ts`, `tenant.service.ts`, `storefront-host.ts` —
  membership and hostname lookups span tenants by definition;
* `tenancy/member.service.ts` — the email → user-id lookup when adding a
  member (users outside the tenant are invisible to RLS); only the id is used;
* `http/rate-limit.ts`;
* `storefront/router.ts` — resolves the tenant from the Host header before
  any tenant is known (domains, published slugs, order-token existence), every
  query filtered by the resolved tenant id;
* `inventory/reservation-expiry.ts`, `commerce/expiry.ts` — the worker lists
  due rows across tenants (ids only); each change then runs in that tenant's
  own `withTenant()` transaction;
* `domains/domain.service.ts` — `recheckPendingDomains` lists due claims across
  tenants (ids, hostnames, tokens) and `isCertificateAllowed` looks a hostname
  up before any tenant is known; every change runs in `withTenant()`. Adding,
  verifying, switching and removing domains are tenant-scoped (RLS). The
  one-ACTIVE-row-per-hostname index spans tenants, so a verification that
  collides with another tenant's active domain fails without either tenant
  seeing the other's row;
* `identity/account.service.ts` — account deletion reads the user's
  memberships across tenants to refuse a sole owner;
* `platform/*` — the platform admin area (every function first calls
  `authorizeAdmin`), job heartbeats and the retention job, readiness;
  `platform/purge.service.ts` deletes one tenant's rows, each statement
  filtered by that tenant id;
* `scripts/*` — operator CLIs run on the server (`platform-admin`,
  `domain-certs`, demo data).

Payment webhooks do **not** use the system role: the tenant comes from the
webhook URL, the notification is verified with that tenant's credential, and
all reads and writes run in `withTenant()`.

Review rule: a new import of `systemDb` outside these places needs a written
justification in the file.

## Cache isolation

Storefront data is cached with `'use cache'` in `src/app/site/cached.ts`.
Every cached function takes `tenantId` as an argument (part of the cache
key) and tags its entry with `site:<tenantId>` and the global `site:*`.
Tenant mutations invalidate `site:<tenantId>` only; changes that affect
every tenant at once (plan entitlements edited by a platform admin)
invalidate `site:*`. Suspension and reactivation invalidate the tenant's
tag. Test #14 (cache isolation) is the HTTP smoke test described in
testing.md: updating tenant A refreshes A and never shows on B.

## Tests

`tests/tenant-isolation.test.ts` runs against real PostgreSQL with the real
roles and migrations: unfiltered queries return only the pinned tenant;
unpinned queries return nothing; cross-tenant read/update/delete affect 0 rows;
cross-tenant insert is rejected by RLS; identity tables are not readable;
malformed tenant ids are rejected before SQL; the pin does not leak across
pooled transactions; the audit log is append-only even for the owner.
