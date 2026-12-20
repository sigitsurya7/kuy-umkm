import "server-only";
import type { Order, OrderStatus, Prisma } from "@/generated/prisma/client";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { PAGE_SIZE } from "@/server/modules/shared/schemas";
import { authorize, can, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { ORDER_STATUS_LABEL } from "./labels";
import { addEvent, commitOrderStock, lockOrder, releaseOrderStock, restockOrder } from "./order-flow";
import type { CancelOrderInput, OrderListQuery, ShipOrderInput } from "./schemas";

/**
 * Seller-side order management. Lifecycle:
 *
 *   PENDING ──confirm / paid webhook──▶ CONFIRMED ──ship──▶ SHIPPED ──▶ COMPLETED
 *      │                                   │  └──────(pickup)───────────▲
 *      ├──expiry job──▶ EXPIRED            └──cancel (optional restock)──▶ CANCELLED
 *      └──cancel (stock released)──▶ CANCELLED
 *
 * Every action locks the order row, checks the transition, writes an
 * order_event (buyer-visible timeline) and an audit_log entry. Refunds are
 * recorded manually: no provider refund API is called.
 */

function actorOf(ctx: TenantContext) {
  return { type: "USER" as const, userId: ctx.userId };
}

async function locked(tx: TenantTx, ctx: TenantContext, id: string): Promise<Order> {
  const order = await lockOrder(tx, ctx.tenantId, id);
  if (!order) throw notFound("Pesanan");
  return order;
}

function requireStatus(order: Order, allowed: OrderStatus[], action: string) {
  if (!allowed.includes(order.status)) {
    throw conflict(`Pesanan berstatus "${ORDER_STATUS_LABEL[order.status]}" tidak bisa ${action}.`);
  }
}

function audit(ctx: TenantContext, action: string, order: Pick<Order, "id" | "number">, meta: RequestMeta, metadata: Record<string, string | number | boolean> = {}) {
  return {
    tenantId: ctx.tenantId,
    actorType: "USER" as const,
    actorUserId: ctx.userId,
    action,
    entityType: "order",
    entityId: order.id,
    metadata: { number: order.number, ...metadata },
    meta,
  };
}

// ── Reads ──

/** Phones are stored as 62…; a search for "0812-…" must match too. */
function phoneDigits(q: string): string | null {
  const d = q.replace(/\D/g, "");
  if (d.length < 4) return null;
  return d.startsWith("0") ? `62${d.slice(1)}` : d;
}

export async function listOrders(ctx: TenantContext, query: OrderListQuery) {
  authorize(ctx, "orders.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const q = query.q;
    const phone = phoneDigits(q);
    const where: Prisma.OrderWhereInput = {
      tenantId: ctx.tenantId,
      ...(query.status && { status: query.status }),
      ...(query.attention && { needsAttention: true }),
      ...(q && {
        OR: [
          { number: { contains: q, mode: "insensitive" } },
          { customerName: { contains: q, mode: "insensitive" } },
          ...(phone ? [{ customerPhone: { contains: phone } }] : []),
        ],
      }),
    };
    const total = await tx.order.count({ where });
    const rows = await tx.order.findMany({
      where,
      orderBy: { placedAt: "desc" },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        number: true,
        channel: true,
        status: true,
        paymentStatus: true,
        customerName: true,
        total: true,
        shippingKind: true,
        shippingFee: true,
        needsAttention: true,
        placedAt: true,
        expiresAt: true,
        _count: { select: { items: true } },
      },
    });
    const attentionCount = await tx.order.count({ where: { tenantId: ctx.tenantId, needsAttention: true } });
    return {
      rows: rows.map((o) => ({
        id: o.id,
        number: o.number,
        channel: o.channel,
        status: o.status,
        paymentStatus: o.paymentStatus,
        customerName: o.customerName,
        total: o.total,
        feePending: o.shippingKind === "DELIVERY" && o.shippingFee === null,
        needsAttention: o.needsAttention,
        placedAt: o.placedAt,
        expiresAt: o.status === "PENDING" ? o.expiresAt : null,
        itemCount: o._count.items,
      })),
      total,
      attentionCount,
      page: query.page,
      pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  });
}

export type OrderActions = {
  setShippingFee: boolean;
  confirm: boolean;
  markPaid: boolean;
  ship: boolean;
  complete: boolean;
  cancel: boolean;
  markRefunded: boolean;
  clearAttention: boolean;
};

/** Which actions the current user may take now; the action endpoints re-check everything. */
function actionsFor(ctx: TenantContext, o: Order): OrderActions {
  const feePending = o.shippingKind === "DELIVERY" && o.shippingFee === null;
  const whatsappPending = o.channel === "WHATSAPP" && o.status === "PENDING";
  return {
    setShippingFee: can(ctx, "orders.confirm") && whatsappPending && o.shippingKind === "DELIVERY",
    confirm: can(ctx, "orders.confirm") && whatsappPending && !feePending,
    markPaid:
      can(ctx, "orders.confirm") && o.channel === "WHATSAPP" && o.paymentStatus === "UNPAID" && ["CONFIRMED", "SHIPPED", "COMPLETED"].includes(o.status),
    ship: can(ctx, "orders.fulfill") && o.status === "CONFIRMED" && o.shippingKind === "DELIVERY",
    complete: can(ctx, "orders.fulfill") && (o.status === "SHIPPED" || (o.status === "CONFIRMED" && o.shippingKind !== "DELIVERY")),
    cancel: can(ctx, "orders.cancel") && ["PENDING", "CONFIRMED", "SHIPPED"].includes(o.status),
    markRefunded: can(ctx, "orders.refund") && o.paymentStatus === "PAID" && (o.status === "CANCELLED" || o.status === "EXPIRED"),
    clearAttention: can(ctx, "orders.confirm") && o.needsAttention,
  };
}

export async function getOrder(ctx: TenantContext, id: string) {
  authorize(ctx, "orders.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const order = await tx.order.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: {
        items: { orderBy: { position: "asc" } },
        events: { orderBy: { createdAt: "asc" } },
        payments: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!order) throw notFound("Pesanan");
    const userIds = [...new Set(order.events.map((e) => e.actorUserId).filter((u): u is string => u !== null))];
    const users = userIds.length ? await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    const { items, events, payments, accessTokenHash: _hash, ...fields } = order;
    void _hash;
    return {
      ...fields,
      expiresAt: order.status === "PENDING" ? order.expiresAt : null,
      feePending: order.shippingKind === "DELIVERY" && order.shippingFee === null,
      items: items.map((i) => ({
        id: i.id,
        variantId: i.variantId,
        productName: i.productName,
        variantTitle: i.variantTitle,
        sku: i.sku,
        unitPrice: i.unitPrice,
        quantity: i.quantity,
        lineTotal: i.lineTotal,
      })),
      events: events.map((e) => ({
        id: e.id,
        type: e.type,
        message: e.message,
        actor: e.actorType === "USER" ? (e.actorUserId ? (names.get(e.actorUserId) ?? "Anggota tim") : "Anggota tim") : e.actorType === "SYSTEM" ? "Sistem" : "Admin platform",
        createdAt: e.createdAt,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        provider: p.provider,
        mode: p.mode,
        status: p.status,
        amount: p.amount,
        providerReference: p.providerReference,
        providerStatus: p.providerStatus,
        createdAt: p.createdAt,
        paidAt: p.paidAt,
      })),
      actions: actionsFor(ctx, order),
    };
  });
}

// ── Actions ──

/** WhatsApp delivery orders: the seller quotes the shipping fee before confirming. */
export async function setShippingFee(ctx: TenantContext, id: string, fee: number, meta: RequestMeta) {
  authorize(ctx, "orders.confirm");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    if (order.channel !== "WHATSAPP" || order.shippingKind !== "DELIVERY") throw conflict("Ongkir hanya bisa diatur untuk pesanan WhatsApp dengan pengiriman.");
    requireStatus(order, ["PENDING"], "diubah ongkirnya");
    await tx.order.update({ where: { id }, data: { shippingFee: fee, total: order.subtotal + fee } });
    await addEvent(tx, order, actorOf(ctx), "order.shipping_fee_set", `Ongkir ditetapkan penjual.`, { fee });
    await recordAudit(tx, audit(ctx, "order.shipping_fee_set", order, meta, { fee }));
  });
}

/** WhatsApp orders: the seller accepts the order; held stock leaves the warehouse. */
export async function confirmOrder(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "orders.confirm");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    if (order.channel !== "WHATSAPP") throw conflict("Pesanan online dikonfirmasi otomatis setelah pembayaran diterima.");
    requireStatus(order, ["PENDING"], "dikonfirmasi");
    if (order.shippingKind === "DELIVERY" && order.shippingFee === null) throw conflict("Tetapkan ongkir terlebih dahulu sebelum mengonfirmasi.");
    await commitOrderStock(tx, { tenantId: ctx.tenantId, userId: ctx.userId }, id);
    await tx.order.update({ where: { id }, data: { status: "CONFIRMED", confirmedAt: new Date(), expiresAt: null } });
    await addEvent(tx, order, actorOf(ctx), "order.confirmed", "Pesanan dikonfirmasi penjual.");
    await recordAudit(tx, audit(ctx, "order.confirmed", order, meta));
  });
}

/** WhatsApp orders paid outside the platform (transfer, cash). Online payments only come from the provider webhook. */
export async function markOrderPaid(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "orders.confirm");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    if (order.channel !== "WHATSAPP") throw conflict("Status pembayaran pesanan online hanya diperbarui oleh penyedia pembayaran.");
    requireStatus(order, ["CONFIRMED", "SHIPPED", "COMPLETED"], "ditandai lunas");
    if (order.paymentStatus !== "UNPAID") throw conflict("Pesanan ini sudah ditandai lunas.");
    await tx.order.update({ where: { id }, data: { paymentStatus: "PAID" } });
    await addEvent(tx, order, actorOf(ctx), "payment.recorded", "Pembayaran dicatat oleh penjual.");
    await recordAudit(tx, audit(ctx, "order.marked_paid", order, meta, { total: order.total }));
  });
}

export async function shipOrder(ctx: TenantContext, id: string, input: ShipOrderInput, meta: RequestMeta) {
  authorize(ctx, "orders.fulfill");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    requireStatus(order, ["CONFIRMED"], "dikirim");
    if (order.shippingKind !== "DELIVERY") throw conflict("Pesanan ambil sendiri tidak dikirim; tandai selesai saat sudah diambil.");
    await tx.order.update({ where: { id }, data: { status: "SHIPPED", shippedAt: new Date(), courier: input.courier, trackingNumber: input.trackingNumber } });
    await addEvent(
      tx,
      order,
      actorOf(ctx),
      "order.shipped",
      input.trackingNumber ? `Pesanan dikirim melalui ${input.courier} (resi ${input.trackingNumber}).` : `Pesanan dikirim melalui ${input.courier}.`,
    );
    await recordAudit(tx, audit(ctx, "order.shipped", order, meta, { courier: input.courier }));
  });
}

export async function completeOrder(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "orders.fulfill");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    if (!(order.status === "SHIPPED" || (order.status === "CONFIRMED" && order.shippingKind !== "DELIVERY"))) {
      throw conflict(
        order.status === "CONFIRMED"
          ? "Kirim pesanan terlebih dahulu sebelum menandainya selesai."
          : `Pesanan berstatus "${ORDER_STATUS_LABEL[order.status]}" tidak bisa diselesaikan.`,
      );
    }
    await tx.order.update({ where: { id }, data: { status: "COMPLETED", completedAt: new Date() } });
    await addEvent(tx, order, actorOf(ctx), "order.completed", "Pesanan selesai.");
    await recordAudit(tx, audit(ctx, "order.completed", order, meta));
  });
}

/**
 * PENDING: held stock is released and open payment attempts are closed.
 * CONFIRMED / SHIPPED: sold stock goes back to the warehouse if `restock`.
 * A paid order is flagged so the seller remembers to refund the buyer.
 */
export async function cancelOrder(ctx: TenantContext, id: string, input: CancelOrderInput, meta: RequestMeta) {
  authorize(ctx, "orders.cancel");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    requireStatus(order, ["PENDING", "CONFIRMED", "SHIPPED"], "dibatalkan");
    let restocked = false;
    if (order.status === "PENDING") {
      await releaseOrderStock(tx, ctx.tenantId, id, "RELEASED");
      await tx.payment.updateMany({ where: { tenantId: ctx.tenantId, orderId: id, status: "PENDING" }, data: { status: "FAILED" } });
    } else if (input.restock) {
      await restockOrder(tx, { tenantId: ctx.tenantId, userId: ctx.userId }, id);
      restocked = true;
    }
    const paid = order.paymentStatus === "PAID";
    await tx.order.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelReason: input.reason,
        expiresAt: null,
        paymentStatus: order.paymentStatus === "PENDING" ? "UNPAID" : order.paymentStatus,
        ...(paid && { needsAttention: true }),
      },
    });
    await addEvent(tx, order, actorOf(ctx), "order.cancelled", `Pesanan dibatalkan penjual: ${input.reason}`, { restocked });
    if (paid) await addEvent(tx, order, actorOf(ctx), "order.refund_due", "Pesanan sudah dibayar; dana perlu dikembalikan ke pembeli.");
    await recordAudit(tx, audit(ctx, "order.cancelled", order, meta, { from: order.status, restocked, paid }));
  });
}

/** Records a refund the seller made outside the platform (provider dashboard or transfer). */
export async function markOrderRefunded(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "orders.refund");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    requireStatus(order, ["CANCELLED", "EXPIRED"], "ditandai dana dikembalikan");
    if (order.paymentStatus !== "PAID") throw conflict("Hanya pesanan yang sudah dibayar yang bisa ditandai dana dikembalikan.");
    await tx.order.update({ where: { id }, data: { paymentStatus: "REFUNDED", needsAttention: false } });
    await addEvent(tx, order, actorOf(ctx), "payment.refunded", "Dana telah dikembalikan ke pembeli.");
    await recordAudit(tx, audit(ctx, "order.refunded", order, meta, { total: order.total }));
  });
}

export async function clearOrderAttention(ctx: TenantContext, id: string, note: string, meta: RequestMeta) {
  authorize(ctx, "orders.confirm");
  await withTenant(ctx.tenantId, async (tx) => {
    const order = await locked(tx, ctx, id);
    if (!order.needsAttention) throw conflict("Pesanan ini tidak sedang ditandai.");
    await tx.order.update({ where: { id }, data: { needsAttention: false } });
    await addEvent(tx, order, actorOf(ctx), "order.attention_cleared", `Tanda perhatian dihapus: ${note}`);
    await recordAudit(tx, audit(ctx, "order.attention_cleared", order, meta));
  });
}
