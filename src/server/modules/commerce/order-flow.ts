import "server-only";
import type { ActorType, Order, Prisma } from "@/generated/prisma/client";
import type { TenantTx } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { applyMovements, consumeReservation, lockBalance, releaseReservation, type Actor, type MovementEntry } from "@/server/modules/inventory/ledger";

/**
 * Stock and timeline primitives shared by checkout, the dashboard, payment
 * webhooks and the expiry job. All run inside the caller's withTenant()
 * transaction, after the order row has been locked with lockOrder().
 */

export const ORDER_REF = "order";

/** Locks the order row for the rest of the transaction. `skipLocked` returns null if another worker holds it. */
export async function lockOrder(tx: TenantTx, tenantId: string, orderId: string, skipLocked = false): Promise<Order | null> {
  const rows = skipLocked
    ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM orders WHERE id = ${orderId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE SKIP LOCKED`
    : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM orders WHERE id = ${orderId}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
  if (rows.length === 0) return null;
  return tx.order.findUniqueOrThrow({ where: { id: orderId } });
}

export type EventActor = { type: ActorType; userId: string | null };

export async function addEvent(
  tx: TenantTx,
  order: Pick<Order, "id" | "tenantId">,
  actor: EventActor,
  type: string,
  message: string,
  metadata: Prisma.InputJsonObject = {},
) {
  await tx.orderEvent.create({
    data: { tenantId: order.tenantId, orderId: order.id, type, message, actorType: actor.type, actorUserId: actor.userId, metadata },
  });
}

async function activeReservations(tx: TenantTx, tenantId: string, orderId: string) {
  return tx.stockReservation.findMany({
    where: { tenantId, referenceType: ORDER_REF, referenceId: orderId, status: "ACTIVE" },
    orderBy: [{ warehouseId: "asc" }, { variantId: "asc" }],
    select: { id: true, variantId: true, quantity: true },
  });
}

/** Returns held stock to availability (cancel / expiry before confirmation). */
export async function releaseOrderStock(tx: TenantTx, tenantId: string, orderId: string, outcome: "RELEASED" | "EXPIRED") {
  for (const r of await activeReservations(tx, tenantId, orderId)) await releaseReservation(tx, tenantId, r.id, outcome);
}

/**
 * Stock leaves the warehouse for a confirmed order. Active reservations are
 * consumed; tracked lines without one (their hold lapsed — e.g. paid after
 * expiry) are sold from the default warehouse if stock is available.
 * Throws INSUFFICIENT_STOCK *before writing anything* if that is not possible.
 */
export async function commitOrderStock(tx: TenantTx, actor: Actor, orderId: string) {
  const items = await tx.orderItem.findMany({ where: { tenantId: actor.tenantId, orderId, tracksInventory: true }, select: { variantId: true, quantity: true, productName: true } });
  const reservations = await activeReservations(tx, actor.tenantId, orderId);
  const reserved = new Map<string, number>();
  for (const r of reservations) reserved.set(r.variantId, (reserved.get(r.variantId) ?? 0) + r.quantity);

  const missing = new Map<string, { quantity: number; label: string }>();
  for (const i of items) {
    const gap = i.quantity - (reserved.get(i.variantId) ?? 0);
    if (gap > 0) missing.set(i.variantId, { quantity: (missing.get(i.variantId)?.quantity ?? 0) + gap, label: i.productName });
  }

  let entries: MovementEntry[] = [];
  if (missing.size > 0) {
    const warehouse = await tx.warehouse.findFirst({ where: { tenantId: actor.tenantId, isDefault: true, isActive: true }, select: { id: true } });
    if (!warehouse) throw new AppError("INSUFFICIENT_STOCK", "Tidak ada gudang utama aktif untuk mengambil stok.");
    entries = [...missing].map(([variantId, m]) => ({ warehouseId: warehouse.id, variantId, quantity: -m.quantity, kind: "SALE", referenceType: ORDER_REF, referenceId: orderId }));
    // Check everything first (rows stay locked), so a shortage throws before any write.
    for (const e of [...entries].sort((a, b) => a.variantId.localeCompare(b.variantId))) {
      const b = await lockBalance(tx, actor.tenantId, e.warehouseId, e.variantId);
      if (b.onHand - b.reserved < -e.quantity) {
        throw new AppError("INSUFFICIENT_STOCK", `Stok ${missing.get(e.variantId)?.label ?? "produk"} tidak mencukupi.`, {
          variantId: e.variantId,
          available: b.onHand - b.reserved,
          requested: -e.quantity,
        });
      }
    }
  }

  for (const r of reservations) await consumeReservation(tx, actor, r.id);
  if (entries.length) await applyMovements(tx, actor, entries, new Map([...missing].map(([id, m]) => [id, m.label])));
}

/**
 * Puts sold stock back (cancellation after confirmation): one RETURN per
 * variant/warehouse for whatever this order sold and has not yet returned.
 */
export async function restockOrder(tx: TenantTx, actor: Actor, orderId: string) {
  const moves = await tx.stockMovement.groupBy({
    by: ["warehouseId", "variantId"],
    where: { tenantId: actor.tenantId, referenceType: ORDER_REF, referenceId: orderId, kind: { in: ["SALE", "RETURN"] } },
    _sum: { quantity: true },
  });
  const entries: MovementEntry[] = moves
    .filter((m) => (m._sum.quantity ?? 0) < 0)
    .map((m) => ({ warehouseId: m.warehouseId, variantId: m.variantId, quantity: -(m._sum.quantity ?? 0), kind: "RETURN", referenceType: ORDER_REF, referenceId: orderId, reason: "Pesanan dibatalkan" }));
  if (entries.length) await applyMovements(tx, actor, entries, new Map());
}
