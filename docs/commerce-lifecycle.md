# Commerce lifecycle

Cart, checkout, orders, payments, shipping and the expiry worker (Phase 6).
Code: `src/server/modules/commerce/`, storefront UI in
`src/components/storefront/cart/`, dashboard pages `/t/<slug>/orders` and
`/t/<slug>/sales`.

## Seller setup

*Penjualan* page (`business.update`; payment keys need `payments.manage`, owner only):

| Setting | Effect |
|---|---|
| `checkoutEnabled` | Shows "Tambah ke keranjang", the cart icon and `/keranjang` on the storefront. Off by default. |
| `whatsappEnabled` | WhatsApp orders. Requires the business's WhatsApp number. |
| `onlineProvider` | `MIDTRANS` or `XENDIT`. Requires a stored credential for that provider. |
| `whatsappHoldHours` (1–168) | How long a WhatsApp order holds stock while waiting for the seller. |
| `paymentWindowMinutes` (15–1440) | How long an online order waits for payment. |
| Shipping methods | `PICKUP` (always free) or `DELIVERY` with a flat fee, or no fee (= "the seller quotes it later", WhatsApp only). Optional list of served cities. |

There is no courier rate API: fees are flat per method (open decision 4 in
implementation-status.md).

## Checkout

1. The cart lives in the buyer's browser (`localStorage`, one origin per store,
   so carts never mix between tenants). Only variant ids and quantities are
   sent; names and prices in the cart are a display snapshot.
2. `POST /api/toko/keranjang` re-prices from the database: published,
   non-deleted products, active variants, availability in the default
   warehouse. Lines that cannot be bought are returned in `unavailable`.
3. `POST /api/toko/checkout` validates with the same schema as the browser
   (`checkoutSchema`) and in **one transaction**:
   * re-prices every line and resolves the shipping method (city must be served;
     online orders need a known fee);
   * compares the total with `expectedTotal`; if they differ it answers **409
     `PRICE_CHANGED`** with the current total, and nothing is written;
   * upserts the customer by phone (`ON CONFLICT` on the tenant's unique phone);
   * numbers the order `INV-000001…` per tenant;
   * creates the order with **snapshots** (product name, variant, SKU, price,
     shipping method, address), so later catalog edits or deletions never
     change history;
   * reserves stock in the default warehouse, in variant-id order (no
     deadlocks); a shortage aborts everything with **409 `INSUFFICIENT_STOCK`**;
   * writes `order.placed` and generates a 32-byte random status token. Only
     its SHA-256 hash is stored.
4. WhatsApp: the response carries a `wa.me` link with the order number, items,
   shipping, total (or "ongkir mohon dikonfirmasi") and the status-page URL.
   Online: a payment attempt is created at the provider **after** the
   transaction commits (no network call holds row locks). If the provider
   rejects the request, the attempt is marked `FAILED`, the order is cancelled,
   its stock is released, and the buyer gets **502 `UPSTREAM_FAILED`**.

Guards on the storefront API: the `Origin` host must equal the store host
(403 otherwise). Rate limits per tenant and IP: checkout 10 per 10 minutes,
retry payment 10 per 10 minutes, quote 120 per minute. A hidden honeypot field
must stay empty.

The per-tenant order-number counter row is locked until commit, so checkouts
of one tenant are written one after another. This keeps numbering gap-free.
Throughput per tenant is therefore bounded by transaction latency (tens of
milliseconds), which is acceptable for UMKM volumes.

## Order states

```
PENDING ──seller confirms (WhatsApp) / paid notification (online)──▶ CONFIRMED
   │                                                                   │
   │                                            ship (delivery) ──▶ SHIPPED ──▶ COMPLETED
   │                                            complete (pickup / no shipping) ─▲
   ├── deadline passed (worker) ──▶ EXPIRED
   └── cancelled by seller ──▶ CANCELLED ◀── cancel (CONFIRMED / SHIPPED, optional restock)
```

| Action | Permission | Rule | Stock |
|---|---|---|---|
| Set shipping fee | `orders.confirm` | WhatsApp, delivery, PENDING | — |
| Confirm | `orders.confirm` | WhatsApp, PENDING, fee known | reservations consumed → `SALE` |
| Mark paid | `orders.confirm` | WhatsApp, after confirmation, UNPAID | — |
| Ship | `orders.fulfill` | CONFIRMED, delivery; courier required | — |
| Complete | `orders.fulfill` | SHIPPED, or CONFIRMED pickup | — |
| Cancel | `orders.cancel` | PENDING / CONFIRMED / SHIPPED | PENDING: release; later: `RETURN` if restock |
| Refund recorded | `orders.refund` | CANCELLED / EXPIRED and PAID | — |
| Clear attention | `orders.confirm` | flagged; note required | — |

Every action locks the order row (`SELECT … FOR UPDATE`), checks the
transition, and writes an `order_events` row and an `audit_logs` entry.
Online payment status is changed **only** by verified provider notifications,
never by the dashboard or the browser redirect.

Refunds are **recorded**, not executed: the seller refunds in the provider
dashboard or by transfer, then marks it here. No provider refund API is called.

### Needs attention

`needs_attention` flags orders where money and stock disagree and a person
must decide:

* paid after the order expired (confirmed automatically if stock is still
  available, otherwise left EXPIRED and paid);
* paid after the seller cancelled, or a second payment;
* the provider reported a different amount than the attempt (the order stays
  PENDING);
* a paid order was cancelled (refund due).

The order list shows the count; the detail page shows the cause in the timeline.

## Payments

Adapters in `gateways/` (Midtrans Snap, Xendit Invoice). They are stateless and
get the tenant's decrypted credential per call.

| | Midtrans | Xendit |
|---|---|---|
| Create | `POST /snap/v1/transactions` (sandbox/production host), Basic auth with the server key, `X-Override-Notification` = tenant webhook URL | `POST /v2/invoices`, Basic auth with the secret key |
| Our id | `order_id` = payment id | `external_id` = payment id |
| Authenticity | `signature_key = SHA512(order_id + status_code + gross_amount + server_key)` | `x-callback-token` header = the tenant's verification token |
| Event key | `transaction_id:transaction_status:fraud_status` | `invoice id:status` |

The webhook URL is per tenant: `/api/v1/webhooks/{midtrans|xendit}/<tenantId>`.
The notification is verified with **that tenant's** credential, so a key of
tenant A cannot move an order of tenant B.

Processing (`webhook.service.ts`), in one transaction with the order locked:

* `(tenant_id, provider, event_key)` is unique. A repeat delivery answers
  `duplicate` (200) without effect. Parallel deliveries are serialized by the
  index, and the loser is reported as `duplicate`. A failed processing rolls
  back the event row, so the provider's retry is processed.
* `settlement` / `capture` (accepted) → payment PAID; a PENDING order is
  confirmed and its stock committed. A failed commit (stock gone after the hold
  lapsed) never throws, because that would make the provider retry forever. The
  order is flagged instead.
* `expire` / `deny` / `cancel` / `failure` → attempt FAILED/EXPIRED. A paid
  attempt is never downgraded. The buyer can start a new attempt from the
  status page while the order is open.
* `pending`, refunds, chargebacks → recorded, ignored.

Responses: 200 for anything handled, 401 bad signature/token, 404 unknown
tenant or no credential, 422 malformed JSON, 5xx only for real failures.

**Not verified against the real sandboxes**: no Midtrans or Xendit keys were
available. Request and notification formats follow the providers' public
documentation and are covered by tests with a fake HTTP client.

## Expiry worker

`npm run worker` (`scripts/worker.ts`) runs every `WORKER_INTERVAL_SECONDS`
(default 60) until stopped. With `--once` it does a single pass. Each pass:

1. `expireDueOrders`: PENDING orders past `expires_at`. Each one gets its own
   tenant transaction, `FOR UPDATE SKIP LOCKED`, and a re-check under the
   lock. Reservations are released, open attempts become EXPIRED, the order
   becomes EXPIRED, and `order.expired` is written.
2. `expireDueReservations`: safety net for reservations of any origin.
   Order reservations last 10 minutes longer than the order deadline, so the
   order job always resolves them first.

Running several workers is safe. The worker cannot reach the Next.js cache,
so product pages may show expired stock as held for up to the cache lifetime
(minutes). Checkout always re-checks stock.

## Buyer status page

`/pesanan/<token>` on the store host: status, deadline, items, totals,
courier and tracking number, a buyer-safe timeline (internal events such as
fee quotes or refund notes are hidden), pay / pay-again buttons. It is
`noindex`, sends `no-referrer`, is listed under `Disallow` in robots.txt, and
answers 404 for unknown tokens or tokens of another tenant.
