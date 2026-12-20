import "server-only";
import { systemDb } from "@/server/db/clients";
import { withTenant } from "@/server/db/tenant-tx";
import { addEvent, lockOrder, releaseOrderStock } from "./order-flow";

/**
 * Expires PENDING orders whose deadline passed: releases their stock and
 * closes open payment attempts. Safe to run concurrently (SKIP LOCKED) and
 * repeatedly. The system role only lists due orders across tenants; each
 * order is handled in its own tenant's RLS-scoped transaction.
 * Returns the ids of the tenants that changed (for cache invalidation).
 */
export async function expireDueOrders(now = new Date(), batchSize = 200): Promise<{ expired: number; tenants: string[] }> {
  const due = await systemDb().order.findMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
    select: { id: true, tenantId: true },
    orderBy: { expiresAt: "asc" },
    take: batchSize,
  });
  let expired = 0;
  const tenants = new Set<string>();
  for (const d of due) {
    const done = await withTenant(d.tenantId, async (tx) => {
      const order = await lockOrder(tx, d.tenantId, d.id, true);
      // Re-check under the lock: a payment may have confirmed it meanwhile.
      if (!order || order.status !== "PENDING" || !order.expiresAt || order.expiresAt > now) return false;
      await releaseOrderStock(tx, d.tenantId, order.id, "EXPIRED");
      await tx.payment.updateMany({ where: { tenantId: d.tenantId, orderId: order.id, status: "PENDING" }, data: { status: "EXPIRED" } });
      await tx.order.update({
        where: { id: order.id },
        data: { status: "EXPIRED", paymentStatus: order.paymentStatus === "PENDING" ? "UNPAID" : order.paymentStatus, expiresAt: null },
      });
      await addEvent(
        tx,
        order,
        { type: "SYSTEM", userId: null },
        "order.expired",
        order.channel === "WHATSAPP" ? "Pesanan kedaluwarsa karena belum dikonfirmasi penjual." : "Pesanan kedaluwarsa karena belum dibayar.",
      );
      return true;
    });
    if (done) {
      expired++;
      tenants.add(d.tenantId);
    }
  }
  return { expired, tenants: [...tenants] };
}
