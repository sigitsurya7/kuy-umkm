# Authorization

Source of truth: `src/server/modules/authorization/permissions.ts`.

## Identities

* **Tenant members** — a user can belong to many tenants with one role each:
  `OWNER`, `ADMIN`, `STAFF`.
* **Platform admins** — separate table `platform_admins` (`SUPER_ADMIN`,
  `SUPPORT`). A platform role grants nothing inside a tenant's dashboard. The
  platform admin area is not built yet (see implementation-status.md).

## Role → permissions

| Permission | Owner | Admin | Staff |
|---|:-:|:-:|:-:|
| business.update, products.*, customers.*, orders.*, inventory.*, purchasing.manage, website.*, seo.manage, reports.view, members.manage, audit.view | ✓ | ✓ | if granted |
| domains.manage, payments.manage | ✓ | — | if granted |

* STAFF permissions are explicit grants stored on the membership row
  (`tenant_members.permissions`). Unknown strings are ignored when computing
  effective permissions, so a removed permission can never grant access.
* A database CHECK ensures only STAFF rows carry grants.
* Suggested STAFF defaults when adding: products.view, orders.view,
  orders.confirm, orders.fulfill, inventory.view, customers.view.

## Membership management rules

| Actor | May add / change / remove |
|---|---|
| OWNER | any role, including other owners |
| ADMIN (has members.manage) | STAFF only |
| STAFF with members.manage | nobody (role rule wins) |

* Nobody can change or remove their own membership.
* A tenant can never be left without an owner (enforced by the rules above;
  the service also re-checks as defence in depth).
* Adding requires an existing active account. Email invitations are not
  implemented (no email delivery provider configured).

## Enforcement points

1. `authorize(ctx, permission)` at the top of every service function.
2. API routes resolve `TenantContext` via `requireApiTenant()`; they never
   pass request data as a tenant id to services.
3. The UI hides controls the member cannot use (sidebar, row actions) — for
   usability only; every action is enforced server-side.

Tested in `tests/authorization.test.ts`.

## Platform administration (Phase 7)

Platform roles are separate from tenant roles and come from a
`platform_admins` row, granted only with `npm run platform-admin` on the server.

| Ability | SUPER_ADMIN | SUPPORT |
|---|---|---|
| View usage, tenants (detail, members, domains, usage), users, plans, audit log | ✓ | ✓ |
| Suspend / reactivate / purge tenants, change a tenant's plan | ✓ | — |
| Disable / enable users | ✓ | — |
| Create and edit plans and entitlements | ✓ | — |

`authorizeAdmin(admin, "view" | "manage")` is the first call of every
`platform/*` service function; routes get the admin from
`requireApiAdmin()` / pages from `requirePageAdmin()`, which answer 404 to
non-admins. Being a platform admin gives no tenant permissions: admins see
tenant data only through these read-only views, not through tenant contexts.

### Plan entitlements
Enforced in the owning services inside the same transaction as the change:
`maxProducts`, `maxWarehouses`, `maxStaff` (non-owner members) → 403
`details.reason = PLAN_LIMIT`; `customDomain` (add, verify, make primary)
and `onlinePayments` (provider setting, credentials, checkout channel offered
to buyers) → 403 `details.reason = PLAN_FEATURE`. Missing or malformed
entitlements fail closed. Tested in `tests/platform.test.ts` and
`tests/domains.test.ts`.

