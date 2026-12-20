import "server-only";
import type { StockMovementKind } from "@/generated/prisma/client";
import type { TenantTx } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";

/**
 * Inventory ledger core — the ONLY code that changes inventory_balances.
 * Everything (adjustments, transfers, counts, receipts, reservations, sales)
 * goes through these functions inside the caller's withTenant() transaction.
 *
 * Concurrency: each (warehouse, variant) balance row is locked with
 * SELECT … FOR UPDATE before it is read for a decision. Callers that touch
 * several rows lock them in a stable order (warehouse id, variant id) so two
 * transactions cannot deadlock on each other. The database CHECK
 * 0 <= reserved <= on_hand is the final guard.
 */

export type Balance = { onHand: number; reserved: number };

export type Actor = { tenantId: string; userId: string | null };

export type MovementEntry = {
  warehouseId: string;
  variantId: string;
  /** Signed change of on_hand. */
  quantity: number;
  kind: StockMovementKind;
  referenceType?: string;
  referenceId?: string;
  reason?: string | null;
};

const key = (warehouseId: string, variantId: string) => `${warehouseId}:${variantId}`;

/** Creates the balance row if missing, then locks it for this transaction. */
export async function lockBalance(tx: TenantTx, tenantId: string, warehouseId: string, variantId: string): Promise<Balance> {
  await tx.$executeRaw`
    INSERT INTO inventory_balances (tenant_id, warehouse_id, variant_id, on_hand, reserved, updated_at)
    VALUES (${tenantId}::uuid, ${warehouseId}::uuid, ${variantId}::uuid, 0, 0, now())
    ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ on_hand: number; reserved: number }[]>`
    SELECT on_hand, reserved FROM inventory_balances
    WHERE tenant_id = ${tenantId}::uuid AND warehouse_id = ${warehouseId}::uuid AND variant_id = ${variantId}::uuid
    FOR UPDATE`;
  return { onHand: rows[0].on_hand, reserved: rows[0].reserved };
}

async function writeBalance(tx: TenantTx, tenantId: string, warehouseId: string, variantId: string, b: Balance) {
  await tx.inventoryBalance.update({
    where: { tenantId_warehouseId_variantId: { tenantId, warehouseId, variantId } },
    data: { onHand: b.onHand, reserved: b.reserved },
  });
}

export type StockTarget = { variantId: string; label: string };

/**
 * Validates that every variant is an active, stock-tracked variant of a live
 * product and every warehouse is active — all within the tenant (RLS + filter).
 * Returns display labels for error messages.
 */
export async function loadStockTargets(
  tx: TenantTx,
  tenantId: string,
  variantIds: string[],
  warehouseIds: string[],
): Promise<Map<string, string>> {
  const vIds = [...new Set(variantIds)];
  const wIds = [...new Set(warehouseIds)];
  const variants = await tx.productVariant.findMany({
    where: { tenantId, id: { in: vIds } },
    select: { id: true, title: true, isActive: true, product: { select: { name: true, trackInventory: true, deletedAt: true } } },
  });
  const warehouses = await tx.warehouse.findMany({ where: { tenantId, id: { in: wIds } }, select: { id: true, isActive: true } });
  if (warehouses.length !== wIds.length) throw new AppError("NOT_FOUND", "Gudang tidak ditemukan.");
  if (warehouses.some((w) => !w.isActive)) throw new AppError("CONFLICT", "Gudang tidak aktif.");
  if (variants.length !== vIds.length) throw new AppError("NOT_FOUND", "Produk tidak ditemukan.");

  const labels = new Map<string, string>();
  for (const v of variants) {
    const label = v.title ? `${v.product.name} — ${v.title}` : v.product.name;
    if (!v.isActive || v.product.deletedAt) throw new AppError("CONFLICT", `${label} sudah tidak aktif.`);
    if (!v.product.trackInventory) throw new AppError("CONFLICT", `Stok ${label} tidak dilacak.`);
    labels.set(v.id, label);
  }
  return labels;
}

/**
 * Applies on-hand changes and appends one ledger row per entry. Rejects any
 * change that would make available stock (on_hand − reserved) negative.
 */
export async function applyMovements(
  tx: TenantTx,
  actor: Actor,
  entries: MovementEntry[],
  labels: Map<string, string>,
): Promise<void> {
  const ordered = [...entries].sort((a, b) =>
    a.warehouseId === b.warehouseId ? a.variantId.localeCompare(b.variantId) : a.warehouseId.localeCompare(b.warehouseId),
  );

  const locked = new Map<string, Balance>();
  for (const e of ordered) {
    const k = key(e.warehouseId, e.variantId);
    if (!locked.has(k)) locked.set(k, await lockBalance(tx, actor.tenantId, e.warehouseId, e.variantId));
  }

  for (const e of ordered) {
    if (!Number.isInteger(e.quantity) || e.quantity === 0) throw new Error("ledger: quantity must be a non-zero integer");
    const k = key(e.warehouseId, e.variantId);
    const b = locked.get(k)!;
    const onHand = b.onHand + e.quantity;
    if (onHand < b.reserved) {
      throw new AppError("INSUFFICIENT_STOCK", `Stok ${labels.get(e.variantId) ?? "produk"} tidak mencukupi.`, {
        variantId: e.variantId,
        available: b.onHand - b.reserved,
        requested: -e.quantity,
      });
    }
    b.onHand = onHand;
    await tx.stockMovement.create({
      data: {
        tenantId: actor.tenantId,
        warehouseId: e.warehouseId,
        variantId: e.variantId,
        kind: e.kind,
        quantity: e.quantity,
        onHandAfter: onHand,
        referenceType: e.referenceType,
        referenceId: e.referenceId,
        reason: e.reason ?? null,
        actorUserId: actor.userId,
      },
    });
  }

  for (const [k, b] of locked) {
    const [warehouseId, variantId] = k.split(":");
    await writeBalance(tx, actor.tenantId, warehouseId, variantId, b);
  }
}

// ─── Reservations (used by checkout in Phase 6) ─────────────────────────────

export type ReserveInput = {
  warehouseId: string;
  variantId: string;
  quantity: number;
  referenceType: string;
  referenceId: string;
  expiresAt: Date;
};

/** Holds stock for an unpaid order. Fails if available stock is insufficient. */
export async function reserveStock(tx: TenantTx, tenantId: string, input: ReserveInput, label = "produk"): Promise<string> {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) throw new Error("reserve: quantity must be a positive integer");
  const b = await lockBalance(tx, tenantId, input.warehouseId, input.variantId);
  const available = b.onHand - b.reserved;
  if (available < input.quantity) {
    throw new AppError("INSUFFICIENT_STOCK", `Stok ${label} tidak mencukupi (tersedia ${available}).`, {
      variantId: input.variantId,
      available,
      requested: input.quantity,
    });
  }
  await writeBalance(tx, tenantId, input.warehouseId, input.variantId, { onHand: b.onHand, reserved: b.reserved + input.quantity });
  const r = await tx.stockReservation.create({
    data: {
      tenantId,
      warehouseId: input.warehouseId,
      variantId: input.variantId,
      quantity: input.quantity,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      expiresAt: input.expiresAt,
    },
  });
  return r.id;
}

async function lockActiveReservation(tx: TenantTx, tenantId: string, reservationId: string, skipLocked: boolean) {
  const rows = skipLocked
    ? await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM stock_reservations
        WHERE id = ${reservationId}::uuid AND tenant_id = ${tenantId}::uuid AND status = 'ACTIVE'
        FOR UPDATE SKIP LOCKED`
    : await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM stock_reservations
        WHERE id = ${reservationId}::uuid AND tenant_id = ${tenantId}::uuid AND status = 'ACTIVE'
        FOR UPDATE`;
  if (rows.length === 0) return null;
  return tx.stockReservation.findUniqueOrThrow({ where: { id: reservationId } });
}

/**
 * Returns reserved stock to availability. Idempotent: releasing a reservation
 * that is no longer ACTIVE is a no-op and returns false.
 */
export async function releaseReservation(
  tx: TenantTx,
  tenantId: string,
  reservationId: string,
  outcome: "RELEASED" | "EXPIRED" = "RELEASED",
  options: { skipLocked?: boolean } = {},
): Promise<boolean> {
  const r = await lockActiveReservation(tx, tenantId, reservationId, options.skipLocked ?? false);
  if (!r) return false;
  const b = await lockBalance(tx, tenantId, r.warehouseId, r.variantId);
  await writeBalance(tx, tenantId, r.warehouseId, r.variantId, { onHand: b.onHand, reserved: b.reserved - r.quantity });
  await tx.stockReservation.update({ where: { id: r.id }, data: { status: outcome, resolvedAt: new Date() } });
  return true;
}

/** Converts a reservation into a sale: stock leaves the warehouse. */
export async function consumeReservation(tx: TenantTx, actor: Actor, reservationId: string): Promise<void> {
  const r = await lockActiveReservation(tx, actor.tenantId, reservationId, false);
  if (!r) throw new AppError("CONFLICT", "Reservasi stok sudah tidak aktif.");
  const b = await lockBalance(tx, actor.tenantId, r.warehouseId, r.variantId);
  const onHand = b.onHand - r.quantity;
  await writeBalance(tx, actor.tenantId, r.warehouseId, r.variantId, { onHand, reserved: b.reserved - r.quantity });
  await tx.stockMovement.create({
    data: {
      tenantId: actor.tenantId,
      warehouseId: r.warehouseId,
      variantId: r.variantId,
      kind: "SALE",
      quantity: -r.quantity,
      onHandAfter: onHand,
      referenceType: r.referenceType,
      referenceId: r.referenceId,
      actorUserId: actor.userId,
    },
  });
  await tx.stockReservation.update({ where: { id: r.id }, data: { status: "CONSUMED", resolvedAt: new Date() } });
}

/** Variants (of the given ids) that still have stock on hand or reserved. */
export async function variantsHoldingStock(tx: TenantTx, tenantId: string, variantIds: string[]): Promise<string[]> {
  if (variantIds.length === 0) return [];
  const rows = await tx.inventoryBalance.findMany({
    where: { tenantId, variantId: { in: variantIds }, OR: [{ onHand: { gt: 0 } }, { reserved: { gt: 0 } }] },
    select: { variantId: true },
    distinct: ["variantId"],
  });
  return rows.map((r) => r.variantId);
}
