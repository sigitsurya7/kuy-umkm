# Security

What is implemented, how, and what is still open.

## Authentication
* Argon2id (19 MiB, t=2) via `@node-rs/argon2`. Unknown-email logins run a
  dummy verification so response time does not reveal registered emails; the
  error message is identical for both cases.
* Access token: HS256 JWT (`jose`), 15 minutes, issuer/audience checked,
  algorithm pinned (rejects `alg: none`). The session it names is checked in
  the database on every request, so logout and revocation are immediate.
* Refresh token: 256-bit random, only SHA-256 stored, rotated on every use.
  Claimed with `UPDATE … WHERE used_at IS NULL` so one of two concurrent
  refreshes wins. Replay of a used token after a 15 s grace window revokes the
  whole session and writes an audit entry. Sessions expire after 90 days
  regardless of activity.
* Cookies: HTTP-only, `SameSite=Lax`, `Secure` when `APP_ORIGIN` is https;
  refresh cookie scoped to `/api/v1/auth`.

## Request protection
* CSRF: same-origin check on every state-changing API request, on top of
  `SameSite=Lax`.
* Open redirect: `?next=` accepts only same-origin absolute paths
  (`src/lib/safe-redirect.ts`).
* Host header: parsed by `normalizeHost()` (DNS-label syntax only); unknown
  hosts never map to a tenant; canonical URLs come from the database (primary domain).
* Rate limiting (PostgreSQL fixed window) on register, login, tenant creation.
  Client IP is taken from `X-Real-IP`, which Nginx must overwrite from the
  socket address. Without Nginx (local), all requests share one bucket.
* Input validation with Zod at every API boundary; Prisma parameterizes all
  SQL; the two raw queries (`set_config`, rate-limit upsert) use tagged
  templates (parameterized).
* Errors: unknown exceptions are logged and returned as a generic 500.

## Data
* Tenant isolation: [tenant-isolation.md](tenant-isolation.md).
* Audit log is append-only at the database level (trigger).
* `DATA_ENCRYPTION_KEY` (AES-256-GCM) encrypts integration credentials (see Commerce below).

## Uploads (Phase 4)
* Accepted only through the authenticated API with an image-editing permission;
  size checked before buffering (8 MB) and rate limited per user.
* Files are decoded by sharp (`failOn: error`, 50 MP pixel limit); only JPEG,
  PNG, WebP, AVIF and GIF pass. Every image is re-encoded to WebP, which drops
  EXIF/GPS metadata and anything appended to the original; original bytes are
  never stored or served.
* Object keys are server-generated (`t/{tenantId}/{uuid}.webp`) and the media
  route only serves keys matching that exact pattern (no path traversal), with
  `nosniff` and immutable caching.
* Using a media id on a product or profile is checked under the tenant's RLS,
  so one tenant cannot attach another tenant's image.

## Not yet implemented
* Email verification and password reset (needs an email provider — open decision).
* Two-factor authentication for platform admins.
* No WAF, bot management or CAPTCHA; Nginx adds a coarse per-IP request limit.

## Storefront (Phase 5)
* Tenant content is plain text in validated JSON; no tenant HTML, CSS,
  JavaScript or free-form URLs are rendered. Links are derived (product
  pages, `wa.me/<profile number>`, the profile's https-only social links).
* JSON-LD is serialized with `<` escaped (tested with a `</script>` payload).
* The proxy decides the tenant from verified domains only and strips the
  internal `x-storefront-not-found` header from client requests (tested).
* Cache entries are keyed by tenant id and invalidated per tenant; the HTTP
  smoke test checks that one tenant's update never shows on another's site.

## Commerce and payments (Phase 6)
* **Credentials at rest**: provider keys are encrypted with AES-256-GCM using
  `DATA_ENCRYPTION_KEY` (32 bytes, `key_version` stored for rotation). The
  additional authenticated data is `payment-credential:<tenant>:<provider>`,
  so a ciphertext copied to another tenant or provider fails to decrypt. Keys
  are only decrypted inside the server for a provider call or a webhook
  check. Responses carry the provider, mode and the last 4 characters; audit
  entries carry provider and mode only (both checked by tests and the smoke
  test). Only the OWNER has `payments.manage`.
* **Webhooks**: one URL per tenant; authenticity from the Midtrans SHA-512
  signature or the Xendit callback token, compared in constant time, using
  that tenant's credential. Unverified bodies change nothing. Idempotency is
  enforced by a unique index inside the same transaction as the state change.
  The amount is compared with the attempt; a mismatch never confirms.
  Rejections are logged without the body. Bodies are capped at 64 KiB.
* **Money comes from the server**: prices, fees and totals are recomputed in
  the checkout transaction; the browser's `expectedTotal` only stops a charge
  the buyer did not see. A browser redirect from the provider is never proof
  of payment.
* **Buyer access**: the order status URL holds 32 random bytes; only the
  SHA-256 hash is stored, lookups are tenant-scoped, the page is `noindex`
  with `Referrer-Policy: no-referrer`. Anyone holding the link sees the order
  number, items, totals and shipping progress (as with any link-based
  receipt); the buyer's name, phone and address are not shown.
* **Storefront API**: `Origin` host must equal the store host; per-tenant +
  IP rate limits on quote, checkout and payment retry; honeypot field.
  Buyers have no session, so there is no cookie to steal or ride.
* **Not done**: no fraud scoring, no CAPTCHA, no provider IP allow-listing
  (signatures are the control), no automatic key rotation tooling.

## Security headers (Phase 7)
Set for every response in `next.config.ts` (checked against `next start`):

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` (+ `upgrade-insecure-requests` on https; `'unsafe-eval'` and `ws:` only in development) |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` (buyer order pages: `no-referrer`) |
| `Permissions-Policy` | camera, microphone, geolocation, payment, usb disabled |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Strict-Transport-Security` | `max-age=31536000` when `APP_ORIGIN` is https; no `includeSubDomains`, because tenants' custom domains may have other subdomains we do not serve |

`X-Powered-By` is removed.

**CSP trade-off.** Scripts are limited to the site's own origin, but inline
scripts are allowed. Next.js emits inline bootstrap scripts; the only way to
avoid `'unsafe-inline'` is a per-request nonce, which makes every page
dynamic (no Partial Prerendering, no cached storefront pages). The remaining
risk is an HTML injection, which the rendering model avoids: tenant content
is plain text rendered by React, no tenant HTML/CSS/JS is accepted, and
JSON-LD is escaped. Payment pages (Midtrans Snap, Xendit Invoice) are opened
by redirect, so no third-party script origin is needed.

## Custom domains (Phase 7)
* A domain routes only when `ACTIVE`. Activation needs the TXT record
  `_umkm-verify.<host>` = `umkm-verify=<token>` with a per-claim random token
  (128 bit). Any number of tenants may *claim* a hostname (pending), so a
  squatter cannot block the real owner; a partial unique index allows only
  one `ACTIVE` row per hostname across tenants, so the first to prove
  ownership wins and a later proof by someone else is refused (FAILED).
* Platform hosts, IP addresses, single labels and special-use TLDs
  (`.local`, `.test`, `.internal`, …) are refused.
* TLS certificates are requested only for ACTIVE domains of ACTIVE tenants
  that already point at the server (`scripts/domain-certs.ts`, same rule as
  `GET /api/v1/internal/tls-allowed`). Nginx maps the SNI name to a
  certificate path only when it is a well-formed hostname (no `/` or `..`).
* Verification is rate limited (20 per tenant per 10 minutes) and DNS
  lookups time out after 5 s.
* The Host header is never trusted for anything but lookup: unknown,
  unverified or suspended hosts answer 404; canonical URLs and redirects use
  the primary domain from the database.

## Platform admin (Phase 7)
* A separate identity: a `platform_admins` row (`SUPER_ADMIN` or `SUPPORT`),
  independent of tenant roles. Granted only from the server shell
  (`npm run platform-admin`), never from the UI or API.
* Signed-in non-admins get 404 for `/admin` pages and `/api/v1/admin/*` (the
  area is not advertised); `SUPPORT` can view, every change needs
  `SUPER_ADMIN`. Each change is audited with `actor_type = PLATFORM_ADMIN`.
* Admins cannot disable themselves or other admins, cannot delete their own
  account while they are admins, and cannot deactivate the default plan.
* Purge is irreversible: only for suspended tenants, the exact slug must be
  typed, it runs in one transaction with the tenant row locked. The
  append-only triggers allow `DELETE` only for rows of the tenant named by
  the transaction-local `app.purge_tenant_id` setting, which only the purge
  sets; updates stay forbidden. Audit entries of the tenant are kept.

## Data retention and deletion (Phase 7)
| Data | Kept | Removed by |
|---|---|---|
| Auth sessions and refresh tokens | until 30 days after expiry or revocation | worker job `retention.auth` (hourly) |
| Rate-limit buckets | 1 day | worker job `retention.auth` |
| User account | until the user deletes it | *Akun* page / `DELETE /api/v1/account` (password required). Refused while the user is the only owner of a business, or a platform admin. Sessions and memberships go with it; audit entries keep the user id (no email) |
| Tenant data (catalog, stock, orders, customers, website, media, domains, settings, credentials) | while the tenant exists | platform admin purge (after suspension) |
| Buyer (customer) records and orders | as tenant business records | the tenant (customer soft delete) or tenant purge |
| Audit log | indefinitely (append-only) | not deleted; it holds ids, actions, non-secret metadata and the request IP address and user agent. Pruning old entries is a policy decision still open |
| Backups | `BACKUP_KEEP_DAYS` (14 by default) | `scripts/backup.sh` pruning; off-site copies by their own policy |

A deletion request for a tenant is handled by platform support: suspend,
then purge. Backups taken before a purge still contain the data until they
age out.

## Operations (Phase 7)
* Errors: unhandled server errors are logged as one JSON line with the
  digest shown to the user (`instrumentation.ts`, no headers or query
  strings); users see a generic error page with that code.
* Health endpoints expose only up/down, timings and job names, never error
  messages or configuration.
* Backups run as the migration owner and are written with `umask 077`.
