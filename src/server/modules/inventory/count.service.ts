import "server-only";
import { nextDocumentNumber } from "@/server/db/counters";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { PAGE_SIZE } from "@/server/modules/shared/schemas";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { applyMovements, loadStockTargets, lockBalance } from "./ledger";
import type { CountLinesInput, StartCountInput } from "./schemas";

/**
 * Stock opname. A count snapshots the expected on-hand per variant when it is
 * started; staff enter physical quantities; posting writes a COUNT movement of
 * (counted − on_hand at posting time) for every counted line, so movements
 * that happened during counting are not overwritten blindly.
 */
export async function startCount(ctx: TenantContext, input: StartCountInput, meta: RequestMeta) {
  authorize(ctx, "inventory.adjust");
  return withTenant(ctx.tenantId, async (tx) => {
    const warehouse = await tx.warehouse.findFirst({ where: { id: input.warehouseId, tenantId: ctx.tenantId, isActive: true } });
    if (!warehouse) throw notFound("Gudang");

    const variants = await tx.productVariant.findMany({
      where: {
        tenantId: ctx.tenantId,
        isActive: true,
        product: { deletedAt: null, trackInventory: true },
        ...(input.variantIds && { id: { in: input.variantIds } }),
      },
      select: { id: true, balances: { where: { warehouseId: input.warehouseId }, select: { onHand: true } } },
    });
    if (variants.length === 0) throw conflict("Belum ada produk dengan pelacakan stok untuk dihitung.");
    if (input.variantIds && variants.length !== new Set(input.variantIds).size) throw notFound("Produk");

    const number = await nextDocumentNumber(tx, ctx.tenantId, "OPN");
    const count = await tx.stockCount.create({
      data: {
        tenantId: ctx.tenantId,
        number,
        warehouseId: input.warehouseId,
        note: input.note,
        createdByUserId: ctx.userId,
        lines: { create: variants.map((v) => ({ variantId: v.id, expectedOnHand: v.balances[0]?.onHand ?? 0 })) },
      },
    });
    await recordAudit(tx, audit(ctx, "stock_count.started", count.id, { number }, meta));
    return { id: count.id, number };
  });
}

export async function getCount(ctx: TenantContext, id: string) {
  authorize(ctx, "inventory.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const c = await tx.stockCount.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: {
        warehouse: { select: { name: true } },
        lines: {
          include: { variant: { select: { title: true, sku: true, product: { select: { name: true } } } } },
          orderBy: [{ variant: { product: { name: "asc" } } }, { variant: { position: "asc" } }],
        },
      },
    });
    if (!c) throw notFound("Stok opname");
    return {
      id: c.id,
      number: c.number,
      status: c.status,
      warehouseId: c.warehouseId,
      warehouseName: c.warehouse.name,
      note: c.note,
      createdAt: c.createdAt,
      postedAt: c.postedAt,
      lines: c.lines.map((l) => ({
        variantId: l.variantId,
        item: l.variant.title ? `${l.variant.product.name} — ${l.variant.title}` : l.variant.product.name,
        sku: l.variant.sku,
        expectedOnHand: l.expectedOnHand,
        countedQuantity: l.countedQuantity,
        postedDelta: l.postedDelta,
      })),
    };
  });
}

export async function listCounts(ctx: TenantContext, page: number) {
  authorize(ctx, "inventory.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const where = { tenantId: ctx.tenantId };
    const total = await tx.stockCount.count({ where });
    const rows = await tx.stockCount.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { warehouse: { select: { name: true } }, _count: { select: { lines: true } } },
    });
    return {
      rows: rows.map((c) => ({
        id: c.id,
        number: c.number,
        status: c.status,
        warehouseName: c.warehouse.name,
        lineCount: c._count.lines,
        createdAt: c.createdAt,
        postedAt: c.postedAt,
      })),
      total,
      page,
      pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  });
}

async function lockDraft(tx: TenantTx, tenantId: string, id: string) {
  const rows = await tx.$queryRaw<{ status: string }[]>`
    SELECT status FROM stock_counts WHERE id = ${id}::uuid AND tenant_id = ${tenantId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound("Stok opname");
  if (rows[0].status !== "DRAFT") throw conflict("Stok opname ini sudah diposting atau dibatalkan.");
}

export async function saveCountLines(ctx: TenantContext, id: string, input: CountLinesInput) {
  authorize(ctx, "inventory.adjust");
  await withTenant(ctx.tenantId, async (tx) => {
    await lockDraft(tx, ctx.tenantId, id);
    for (const line of input.lines) {
      const { count } = await tx.stockCountLine.updateMany({
        where: { tenantId: ctx.tenantId, countId: id, variantId: line.variantId },
        data: { countedQuantity: line.countedQuantity },
      });
      if (count === 0) throw new AppError("VALIDATION_FAILED", "Produk tidak termasuk dalam stok opname ini.");
    }
  });
}

export async function postCount(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "inventory.adjust");
  return withTenant(ctx.tenantId, async (tx) => {
    await lockDraft(tx, ctx.tenantId, id);
    const count = await tx.stockCount.findUniqueOrThrow({ where: { id }, include: { lines: true } });
    const counted = count.lines.filter((l) => l.countedQuantity !== null);
    if (counted.length === 0) throw conflict("Belum ada jumlah fisik yang diisi.");

    const labels = await loadStockTargets(tx, ctx.tenantId, counted.map((l) => l.variantId), [count.warehouseId]);
    const ordered = [...counted].sort((a, b) => a.variantId.localeCompare(b.variantId));
    const deltas = new Map<string, number>();
    for (const line of ordered) {
      const balance = await lockBalance(tx, ctx.tenantId, count.warehouseId, line.variantId);
      deltas.set(line.variantId, line.countedQuantity! - balance.onHand);
    }

    const movements = ordered
      .filter((l) => deltas.get(l.variantId) !== 0)
      .map((l) => ({
        warehouseId: count.warehouseId,
        variantId: l.variantId,
        quantity: deltas.get(l.variantId)!,
        kind: "COUNT" as const,
        referenceType: "stock_count",
        referenceId: count.id,
        reason: `Stok opname ${count.number}`,
      }));
    if (movements.length) {
      try {
        await applyMovements(tx, { tenantId: ctx.tenantId, userId: ctx.userId }, movements, labels);
      } catch (error) {
        if (error instanceof AppError && error.code === "INSUFFICIENT_STOCK") {
          const label = labels.get(String(error.details?.variantId)) ?? "produk";
          throw new AppError(
            "INSUFFICIENT_STOCK",
            `Jumlah fisik ${label} lebih kecil dari stok yang sedang dipesan pelanggan.`,
            error.details,
          );
        }
        throw error;
      }
    }

    for (const line of counted) {
      await tx.stockCountLine.update({ where: { id: line.id }, data: { postedDelta: deltas.get(line.variantId)! } });
    }
    await tx.stockCount.update({ where: { id }, data: { status: "POSTED", postedAt: new Date() } });
    await recordAudit(tx, audit(ctx, "stock_count.posted", id, { number: count.number, adjustedLines: movements.length }, meta));
    return { adjustedLines: movements.length };
  });
}

export async function cancelCount(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "inventory.adjust");
  await withTenant(ctx.tenantId, async (tx) => {
    await lockDraft(tx, ctx.tenantId, id);
    await tx.stockCount.update({ where: { id }, data: { status: "CANCELLED" } });
    await recordAudit(tx, audit(ctx, "stock_count.cancelled", id, {}, meta));
  });
}

function audit(ctx: TenantContext, action: string, entityId: string, metadata: Record<string, string | number>, meta: RequestMeta) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType: "stock_count", entityId, metadata, meta };
}
