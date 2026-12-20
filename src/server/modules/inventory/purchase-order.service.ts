import "server-only";
import type { PurchaseOrderStatus } from "@/generated/prisma/client";
import { nextDocumentNumber } from "@/server/db/counters";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { PAGE_SIZE } from "@/server/modules/shared/schemas";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { PO_STATUS_LABEL } from "./labels";
import { applyMovements, loadStockTargets } from "./ledger";
import type { PurchaseOrderInput, ReceiveInput } from "./schemas";

/**
 * Purchase orders. Lifecycle: DRAFT → ORDERED → PARTIALLY_RECEIVED → RECEIVED,
 * or DRAFT/ORDERED → CANCELLED. Only a DRAFT can be edited. Receiving posts
 * RECEIPT movements into the PO's warehouse; a line can never receive more
 * than was ordered (also enforced by a CHECK constraint).
 */

async function lockOrder(tx: TenantTx, tenantId: string, id: string): Promise<PurchaseOrderStatus> {
  const rows = await tx.$queryRaw<{ status: PurchaseOrderStatus }[]>`
    SELECT status FROM purchase_orders WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound("Pesanan pembelian");
  return rows[0].status;
}

/** Supplier must be active and warehouse active; variants must be stock-tracked. */
async function validateReferences(tx: TenantTx, tenantId: string, input: PurchaseOrderInput) {
  const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, tenantId }, select: { isActive: true } });
  if (!supplier) throw notFound("Pemasok");
  if (!supplier.isActive) throw conflict("Pemasok tidak aktif.");
  await loadStockTargets(tx, tenantId, input.lines.map((l) => l.variantId), [input.warehouseId]);
}

function toDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

export async function createPurchaseOrder(ctx: TenantContext, input: PurchaseOrderInput, meta: RequestMeta) {
  authorize(ctx, "purchasing.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    await validateReferences(tx, ctx.tenantId, input);
    const number = await nextDocumentNumber(tx, ctx.tenantId, "PO");
    const po = await tx.purchaseOrder.create({
      data: {
        tenantId: ctx.tenantId,
        number,
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        expectedAt: toDate(input.expectedAt),
        note: input.note,
        createdByUserId: ctx.userId,
        lines: { create: input.lines.map((l) => ({ variantId: l.variantId, quantityOrdered: l.quantityOrdered, unitCost: l.unitCost })) },
      },
    });
    await recordAudit(tx, audit(ctx, "purchase_order.created", po.id, { number }, meta));
    return { id: po.id, number };
  });
}

export async function updatePurchaseOrder(ctx: TenantContext, id: string, input: PurchaseOrderInput, meta: RequestMeta) {
  authorize(ctx, "purchasing.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const status = await lockOrder(tx, ctx.tenantId, id);
    if (status !== "DRAFT") throw conflict("Hanya pesanan pembelian berstatus draf yang bisa diubah.");
    await validateReferences(tx, ctx.tenantId, input);
    await tx.purchaseOrderLine.deleteMany({ where: { tenantId: ctx.tenantId, purchaseOrderId: id } });
    await tx.purchaseOrder.update({
      where: { id },
      data: {
        supplierId: input.supplierId,
        warehouseId: input.warehouseId,
        expectedAt: toDate(input.expectedAt),
        note: input.note,
        lines: { create: input.lines.map((l) => ({ variantId: l.variantId, quantityOrdered: l.quantityOrdered, unitCost: l.unitCost })) },
      },
    });
    await recordAudit(tx, audit(ctx, "purchase_order.updated", id, {}, meta));
  });
}

const TRANSITIONS: Record<"ORDERED" | "CANCELLED", PurchaseOrderStatus[]> = {
  ORDERED: ["DRAFT"],
  CANCELLED: ["DRAFT", "ORDERED"],
};

export async function setPurchaseOrderStatus(
  ctx: TenantContext,
  id: string,
  next: "ORDERED" | "CANCELLED",
  meta: RequestMeta,
) {
  authorize(ctx, "purchasing.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const status = await lockOrder(tx, ctx.tenantId, id);
    if (!TRANSITIONS[next].includes(status)) {
      throw conflict(`Pesanan berstatus "${PO_STATUS_LABEL[status]}" tidak bisa diubah menjadi "${PO_STATUS_LABEL[next]}".`);
    }
    await tx.purchaseOrder.update({
      where: { id },
      data: { status: next, ...(next === "ORDERED" && { orderedAt: new Date() }) },
    });
    await recordAudit(tx, audit(ctx, `purchase_order.${next.toLowerCase()}`, id, { from: status }, meta));
  });
}

export async function receivePurchaseOrder(ctx: TenantContext, id: string, input: ReceiveInput, meta: RequestMeta) {
  authorize(ctx, "purchasing.manage");
  authorize(ctx, "inventory.adjust");
  return withTenant(ctx.tenantId, async (tx) => {
    const status = await lockOrder(tx, ctx.tenantId, id);
    if (status !== "ORDERED" && status !== "PARTIALLY_RECEIVED") {
      throw conflict("Barang hanya bisa diterima untuk pesanan yang sudah dipesan.");
    }
    const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id }, include: { lines: true } });
    const lineById = new Map(po.lines.map((l) => [l.id, l]));
    if (new Set(input.lines.map((l) => l.lineId)).size !== input.lines.length) {
      throw new AppError("VALIDATION_FAILED", "Baris yang sama diisi dua kali.");
    }

    const received = input.lines.map((r) => {
      const line = lineById.get(r.lineId);
      if (!line) throw new AppError("VALIDATION_FAILED", "Baris tidak termasuk dalam pesanan ini.");
      return { line, quantity: r.quantity };
    });
    const labels = await loadStockTargets(tx, ctx.tenantId, received.map((r) => r.line.variantId), [po.warehouseId]);
    for (const { line, quantity } of received) {
      const remaining = line.quantityOrdered - line.quantityReceived;
      if (quantity > remaining) {
        throw new AppError(
          "VALIDATION_FAILED",
          `Jumlah diterima untuk ${labels.get(line.variantId)} melebihi sisa pesanan (${remaining}).`,
        );
      }
    }

    await applyMovements(
      tx,
      { tenantId: ctx.tenantId, userId: ctx.userId },
      received.map(({ line, quantity }) => ({
        warehouseId: po.warehouseId,
        variantId: line.variantId,
        quantity,
        kind: "RECEIPT" as const,
        referenceType: "purchase_order",
        referenceId: po.id,
        reason: `Penerimaan ${po.number}`,
      })),
      labels,
    );
    for (const { line, quantity } of received) {
      await tx.purchaseOrderLine.update({ where: { id: line.id }, data: { quantityReceived: { increment: quantity } } });
    }

    const lines = await tx.purchaseOrderLine.findMany({ where: { tenantId: ctx.tenantId, purchaseOrderId: id } });
    const complete = lines.every((l) => l.quantityReceived >= l.quantityOrdered);
    const nextStatus: PurchaseOrderStatus = complete ? "RECEIVED" : "PARTIALLY_RECEIVED";
    await tx.purchaseOrder.update({ where: { id }, data: { status: nextStatus } });
    await recordAudit(
      tx,
      audit(ctx, "purchase_order.received", id, { number: po.number, units: input.lines.reduce((s, l) => s + l.quantity, 0) }, meta),
    );
    return { status: nextStatus };
  });
}

export async function getPurchaseOrder(ctx: TenantContext, id: string) {
  authorize(ctx, "purchasing.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const po = await tx.purchaseOrder.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: {
        supplier: { select: { name: true } },
        warehouse: { select: { name: true } },
        lines: {
          include: { variant: { select: { title: true, sku: true, product: { select: { name: true } } } } },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!po) throw notFound("Pesanan pembelian");
    return {
      id: po.id,
      number: po.number,
      status: po.status,
      supplierId: po.supplierId,
      supplierName: po.supplier.name,
      warehouseId: po.warehouseId,
      warehouseName: po.warehouse.name,
      expectedAt: po.expectedAt ? po.expectedAt.toISOString().slice(0, 10) : null,
      note: po.note,
      orderedAt: po.orderedAt,
      createdAt: po.createdAt,
      total: po.lines.reduce((s, l) => s + l.quantityOrdered * l.unitCost, 0),
      lines: po.lines.map((l) => ({
        id: l.id,
        variantId: l.variantId,
        item: l.variant.title ? `${l.variant.product.name} — ${l.variant.title}` : l.variant.product.name,
        sku: l.variant.sku,
        quantityOrdered: l.quantityOrdered,
        quantityReceived: l.quantityReceived,
        unitCost: l.unitCost,
      })),
    };
  });
}

export async function listPurchaseOrders(ctx: TenantContext, query: { page: number; status?: PurchaseOrderStatus }) {
  authorize(ctx, "purchasing.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const where = { tenantId: ctx.tenantId, ...(query.status && { status: query.status }) };
    const total = await tx.purchaseOrder.count({ where });
    const rows = await tx.purchaseOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        supplier: { select: { name: true } },
        warehouse: { select: { name: true } },
        lines: { select: { quantityOrdered: true, unitCost: true } },
      },
    });
    return {
      rows: rows.map((po) => ({
        id: po.id,
        number: po.number,
        status: po.status,
        supplierName: po.supplier.name,
        warehouseName: po.warehouse.name,
        expectedAt: po.expectedAt ? po.expectedAt.toISOString().slice(0, 10) : null,
        total: po.lines.reduce((s, l) => s + l.quantityOrdered * l.unitCost, 0),
        createdAt: po.createdAt,
      })),
      total,
      page: query.page,
      pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  });
}

function audit(
  ctx: TenantContext,
  action: string,
  entityId: string,
  metadata: Record<string, string | number>,
  meta: RequestMeta,
) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType: "purchase_order", entityId, metadata, meta };
}
