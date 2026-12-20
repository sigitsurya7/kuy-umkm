import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { nextDocumentNumber } from "@/server/db/counters";
import { withTenant } from "@/server/db/tenant-tx";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { PAGE_SIZE } from "@/server/modules/shared/schemas";
import { forbidden } from "@/server/errors";
import { authorize, can, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { applyMovements, loadStockTargets } from "./ledger";
import type { AdjustmentInput, TransferInput } from "./schemas";

export type StockRow = {
  variantId: string;
  productId: string;
  productName: string;
  variantTitle: string;
  sku: string | null;
  onHand: number;
  reserved: number;
  available: number;
};

/** Stock per tracked variant, for one warehouse or summed over all. */
export async function listStock(ctx: TenantContext, query: { page: number; q: string; warehouseId?: string }) {
  authorize(ctx, "inventory.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const where: Prisma.ProductVariantWhereInput = {
      tenantId: ctx.tenantId,
      isActive: true,
      product: { deletedAt: null, trackInventory: true },
      ...(query.q && {
        OR: [
          { sku: { contains: query.q, mode: "insensitive" } },
          { title: { contains: query.q, mode: "insensitive" } },
          { product: { name: { contains: query.q, mode: "insensitive" } } },
        ],
      }),
    };
    const total = await tx.productVariant.count({ where });
    const variants = await tx.productVariant.findMany({
      where,
      orderBy: [{ product: { name: "asc" } }, { position: "asc" }],
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        title: true,
        sku: true,
        product: { select: { id: true, name: true } },
        balances: {
          where: query.warehouseId ? { warehouseId: query.warehouseId } : {},
          select: { onHand: true, reserved: true },
        },
      },
    });
    const rows: StockRow[] = variants.map((v) => {
      const onHand = v.balances.reduce((s, b) => s + b.onHand, 0);
      const reserved = v.balances.reduce((s, b) => s + b.reserved, 0);
      return {
        variantId: v.id,
        productId: v.product.id,
        productName: v.product.name,
        variantTitle: v.title,
        sku: v.sku,
        onHand,
        reserved,
        available: onHand - reserved,
      };
    });
    return { rows, total, page: query.page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
  });
}

/** Active tracked variants, for pickers in adjustment/transfer/count/purchase forms. */
export async function listTrackedVariants(ctx: TenantContext) {
  if (!can(ctx, "inventory.view") && !can(ctx, "purchasing.manage")) throw forbidden();
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.productVariant.findMany({
      where: { tenantId: ctx.tenantId, isActive: true, product: { deletedAt: null, trackInventory: true } },
      orderBy: [{ product: { name: "asc" } }, { position: "asc" }],
      select: { id: true, title: true, sku: true, product: { select: { name: true } } },
      take: 2000,
    });
    return rows.map((v) => ({
      id: v.id,
      label: v.title ? `${v.product.name} — ${v.title}` : v.product.name,
      sku: v.sku,
    }));
  });
}

export async function adjustStock(ctx: TenantContext, input: AdjustmentInput, meta: RequestMeta) {
  authorize(ctx, "inventory.adjust");
  await withTenant(ctx.tenantId, async (tx) => {
    const labels = await loadStockTargets(tx, ctx.tenantId, [input.variantId], [input.warehouseId]);
    await applyMovements(
      tx,
      { tenantId: ctx.tenantId, userId: ctx.userId },
      [{ warehouseId: input.warehouseId, variantId: input.variantId, quantity: input.quantity, kind: "ADJUSTMENT", reason: input.reason }],
      labels,
    );
    await recordAudit(tx, {
      tenantId: ctx.tenantId,
      actorType: "USER",
      actorUserId: ctx.userId,
      action: "inventory.adjusted",
      entityType: "product_variant",
      entityId: input.variantId,
      metadata: { warehouseId: input.warehouseId, quantity: input.quantity, reason: input.reason },
      meta,
    });
  });
}

/** Moves stock between warehouses atomically (out and in in one transaction). */
export async function createTransfer(ctx: TenantContext, input: TransferInput, meta: RequestMeta) {
  authorize(ctx, "inventory.transfer");
  return withTenant(ctx.tenantId, async (tx) => {
    const labels = await loadStockTargets(
      tx,
      ctx.tenantId,
      input.lines.map((l) => l.variantId),
      [input.fromWarehouseId, input.toWarehouseId],
    );
    const number = await nextDocumentNumber(tx, ctx.tenantId, "TRF");
    const transfer = await tx.stockTransfer.create({
      data: {
        tenantId: ctx.tenantId,
        number,
        fromWarehouseId: input.fromWarehouseId,
        toWarehouseId: input.toWarehouseId,
        note: input.note,
        createdByUserId: ctx.userId,
        lines: { create: input.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })) },
      },
    });
    const ref = { referenceType: "stock_transfer", referenceId: transfer.id };
    await applyMovements(
      tx,
      { tenantId: ctx.tenantId, userId: ctx.userId },
      input.lines.flatMap((l) => [
        { warehouseId: input.fromWarehouseId, variantId: l.variantId, quantity: -l.quantity, kind: "TRANSFER_OUT" as const, ...ref },
        { warehouseId: input.toWarehouseId, variantId: l.variantId, quantity: l.quantity, kind: "TRANSFER_IN" as const, ...ref },
      ]),
      labels,
    );
    await recordAudit(tx, {
      tenantId: ctx.tenantId,
      actorType: "USER",
      actorUserId: ctx.userId,
      action: "inventory.transferred",
      entityType: "stock_transfer",
      entityId: transfer.id,
      metadata: { number, lines: input.lines.length },
      meta,
    });
    return { id: transfer.id, number };
  });
}

export async function listTransfers(ctx: TenantContext, page: number) {
  authorize(ctx, "inventory.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const where = { tenantId: ctx.tenantId };
    const total = await tx.stockTransfer.count({ where });
    const rows = await tx.stockTransfer.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        fromWarehouse: { select: { name: true } },
        toWarehouse: { select: { name: true } },
        lines: { select: { quantity: true } },
      },
    });
    return {
      rows: rows.map((t) => ({
        id: t.id,
        number: t.number,
        from: t.fromWarehouse.name,
        to: t.toWarehouse.name,
        lineCount: t.lines.length,
        units: t.lines.reduce((s, l) => s + l.quantity, 0),
        note: t.note,
        createdAt: t.createdAt,
      })),
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  });
}

export async function listMovements(ctx: TenantContext, query: { page: number; warehouseId?: string; variantId?: string }) {
  authorize(ctx, "inventory.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const where: Prisma.StockMovementWhereInput = {
      tenantId: ctx.tenantId,
      ...(query.warehouseId && { warehouseId: query.warehouseId }),
      ...(query.variantId && { variantId: query.variantId }),
    };
    const total = await tx.stockMovement.count({ where });
    const rows = await tx.stockMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        warehouse: { select: { name: true } },
        variant: { select: { title: true, sku: true, product: { select: { name: true } } } },
      },
    });
    const actorIds = [...new Set(rows.map((r) => r.actorUserId).filter((x): x is string => !!x))];
    const actors = await tx.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } });
    const names = new Map(actors.map((a) => [a.id, a.name]));
    return {
      rows: rows.map((m) => ({
        id: m.id,
        createdAt: m.createdAt,
        kind: m.kind,
        quantity: m.quantity,
        onHandAfter: m.onHandAfter,
        warehouse: m.warehouse.name,
        item: m.variant.title ? `${m.variant.product.name} — ${m.variant.title}` : m.variant.product.name,
        sku: m.variant.sku,
        reason: m.reason,
        actorName: m.actorUserId ? (names.get(m.actorUserId) ?? null) : null,
      })),
      total,
      page: query.page,
      pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  });
}
