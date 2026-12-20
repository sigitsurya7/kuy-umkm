# Inventory lifecycle

Code: `src/server/modules/inventory/`. Migration: `20261220005140_catalog_inventory`.

## Model

* **Balance** `inventory_balances (tenant, warehouse, variant)` → `on_hand`, `reserved`.
  *Available* = `on_hand − reserved`. Database CHECK: `0 <= reserved <= on_hand`.
* **Ledger** `stock_movements` — one row per change of `on_hand`, with the
  signed `quantity`, the resulting `on_hand_after`, kind, reference, reason
  and actor. Append-only: a trigger rejects UPDATE/DELETE for every role
  (including the migration owner), and the runtime role has no grant for it.
* **Reservations** `stock_reservations` hold stock for unpaid orders
  (`ACTIVE → CONSUMED | RELEASED | EXPIRED`). They change `reserved`, not the
  ledger; only consumption (a sale) writes a `SALE` movement.

Only stock-tracked variants (`products.track_inventory = true`, never for
SERVICE products — also a CHECK) of live products in active warehouses can
move. `ledger.loadStockTargets` enforces this for every operation.

## Concurrency

`ledger.lockBalance` creates the balance row if missing (`INSERT … ON CONFLICT
DO NOTHING`) and then locks it (`SELECT … FOR UPDATE`). Operations touching
several rows lock them in a stable order (warehouse id, variant id), so two
transactions cannot deadlock on each other. Every decision ("is there enough
stock?") is made on locked values; the CHECK constraint is the final guard.

Verified by `tests/inventory.test.ts`: 10 parallel reservations of 2 units
against 15 available → exactly 7 succeed, balance ends at reserved = 14.

## Operations

| Operation | Permission | Ledger effect |
|---|---|---|
| Adjustment (with required reason) | inventory.adjust | `ADJUSTMENT ±n` |
| Transfer between warehouses (`TRF-000001`) | inventory.transfer | `TRANSFER_OUT −n` + `TRANSFER_IN +n`, one transaction |
| Stock count / opname (`OPN-000001`) | inventory.adjust | on posting: `COUNT (counted − on_hand at posting time)` per counted line with a difference |
| Purchase order receipt (`PO-000001`) | purchasing.manage + inventory.adjust | `RECEIPT +n` into the PO's warehouse |
| Reservation / release / expiry | checkout, order cancel, expiry worker | none (`reserved` only) |
| Consume reservation (order confirmed) | seller confirm, paid webhook | `SALE −n` |
| Sale without a live reservation (paid after the hold lapsed) | paid webhook | `SALE −n` from the default warehouse if available |
| Restock of a cancelled confirmed order | orders.cancel | `RETURN +n` |

Rules:
* No operation may make available stock negative (`INSUFFICIENT_STOCK`, 409).
  An adjustment cannot eat into reserved stock.
* A stock count snapshots the expected quantity when started, but posts the
  difference against the **locked on-hand at posting time**, so sales during
  counting are not overwritten. Lines left empty are not changed.
* Purchase orders: `DRAFT → ORDERED → PARTIALLY_RECEIVED → RECEIVED`;
  `DRAFT/ORDERED → CANCELLED`. Only drafts can be edited. A line can never
  receive more than ordered (service check + CHECK constraint). The order row
  is locked (`FOR UPDATE`) while receiving.
* Document numbers come from `tenant_counters` (per tenant, row-locked upsert).
* A product cannot be deleted, have tracking turned off, or lose a variant,
  while that stock is on hand or reserved. A warehouse holding stock cannot be
  deactivated. Product deletion is soft, so the ledger keeps its references.

## Expiry

`reservation-expiry.expireDueReservations(now, batch)` finds due reservations
with the system role and releases each in its tenant's own RLS-scoped
transaction with `FOR UPDATE SKIP LOCKED`; release is idempotent. It runs in
every pass of the worker (`npm run worker`), after the order expiry job. See
[commerce-lifecycle.md](commerce-lifecycle.md#expiry-worker).
