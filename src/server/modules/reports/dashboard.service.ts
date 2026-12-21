import "server-only";
import type { OrderStatus, PaymentStatus } from "@/generated/prisma/client";
import { withTenant } from "@/server/db/tenant-tx";
import { authorize, can, type TenantContext } from "@/server/modules/tenancy/tenant-context";

/**
 * Business overview for the dashboard home (docs/implementation-status.md →
 * Analytics). Every figure is a query over the tenant's own orders and
 * stock at request time; nothing is estimated or sampled.
 *
 * Definitions:
 *   paid sales   — sum of order totals with payment status PAID that are not
 *                  cancelled, by order date (placed_at). Refunded orders
 *                  (payment status REFUNDED) are excluded.
 *   periods      — the last 30 days vs the 30 days before, ending now.
 *   best sellers — quantity sold in the last 30 days on orders that were not
 *                  cancelled or expired.
 *   low stock    — stock-tracked active variants of live products whose
 *                  available quantity (on hand − reserved, all warehouses)
 *                  is at or below LOW_STOCK_THRESHOLD.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const LOW_STOCK_THRESHOLD = 5;

export type PeriodSales = { orders: number; paidOrders: number; paidSales: number };

export type BusinessOverview = {
  current: PeriodSales;
  previous: PeriodSales;
  openOrders: { pending: number; confirmed: number; needsAttention: number };
  recentOrders: { id: string; number: string; customerName: string; total: number; status: OrderStatus; paymentStatus: PaymentStatus; placedAt: Date }[];
  bestSellers: { productName: string; variantTitle: string; quantity: number; sales: number }[];
  lowStock: { productId: string; productName: string; variantTitle: string; sku: string | null; available: number }[] | null;
};

export async function getBusinessOverview(ctx: TenantContext, now = new Date()): Promise<BusinessOverview> {
  authorize(ctx, "reports.view");
  const showStock = can(ctx, "inventory.view");
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const before = new Date(now.getTime() - 60 * DAY_MS);
  const tenantId = ctx.tenantId;

  return withTenant(tenantId, async (tx) => {
    const period = async (from: Date, to: Date): Promise<PeriodSales> => {
      const orders = await tx.order.count({ where: { tenantId, placedAt: { gte: from, lt: to } } });
      const paid = await tx.order.aggregate({
        where: { tenantId, placedAt: { gte: from, lt: to }, paymentStatus: "PAID", status: { not: "CANCELLED" } },
        _count: { _all: true },
        _sum: { total: true },
      });
      return { orders, paidOrders: paid._count._all, paidSales: paid._sum.total ?? 0 };
    };
    const current = await period(since, now);
    const previous = await period(before, since);

    const pending = await tx.order.count({ where: { tenantId, status: "PENDING" } });
    const confirmed = await tx.order.count({ where: { tenantId, status: "CONFIRMED" } });
    const needsAttention = await tx.order.count({ where: { tenantId, needsAttention: true } });

    const recentOrders = await tx.order.findMany({
      where: { tenantId },
      orderBy: { placedAt: "desc" },
      take: 5,
      select: { id: true, number: true, customerName: true, total: true, status: true, paymentStatus: true, placedAt: true },
    });

    const best = await tx.$queryRaw<{ product_name: string; variant_title: string; quantity: bigint; sales: bigint }[]>`
      SELECT i.product_name, i.variant_title, SUM(i.quantity) AS quantity, SUM(i.line_total) AS sales
      FROM order_items i
      JOIN orders o ON o.tenant_id = i.tenant_id AND o.id = i.order_id
      WHERE i.tenant_id = ${tenantId}::uuid
        AND o.placed_at >= ${since}
        AND o.status NOT IN ('CANCELLED', 'EXPIRED')
      GROUP BY i.variant_id, i.product_name, i.variant_title
      ORDER BY quantity DESC, sales DESC
      LIMIT 5`;

    const lowStock = showStock
      ? await tx.$queryRaw<{ product_id: string; product_name: string; variant_title: string; sku: string | null; available: bigint }[]>`
          SELECT p.id AS product_id, p.name AS product_name, v.title AS variant_title, v.sku,
                 COALESCE(SUM(b.on_hand - b.reserved), 0) AS available
          FROM product_variants v
          JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
          LEFT JOIN inventory_balances b ON b.tenant_id = v.tenant_id AND b.variant_id = v.id
          WHERE v.tenant_id = ${tenantId}::uuid
            AND v.is_active AND p.track_inventory AND p.deleted_at IS NULL AND p.status <> 'ARCHIVED'
          GROUP BY p.id, p.name, v.id, v.title, v.sku
          HAVING COALESCE(SUM(b.on_hand - b.reserved), 0) <= ${LOW_STOCK_THRESHOLD}
          ORDER BY available ASC, p.name ASC
          LIMIT 10`
      : null;

    return {
      current,
      previous,
      openOrders: { pending, confirmed, needsAttention },
      recentOrders,
      bestSellers: best.map((b) => ({ productName: b.product_name, variantTitle: b.variant_title, quantity: Number(b.quantity), sales: Number(b.sales) })),
      lowStock: lowStock?.map((l) => ({ productId: l.product_id, productName: l.product_name, variantTitle: l.variant_title, sku: l.sku, available: Number(l.available) })) ?? null,
    };
  });
}

/**
 * Counts behind the header's notification centre: open work the member can
 * act on. Each figure is gated by the permission of the page it links to, so
 * a member never sees counts for data they cannot open. Same definitions as
 * the business overview (pending/attention orders, low stock).
 */
export type AttentionSummary = { pendingOrders: number | null; attentionOrders: number | null; lowStock: number | null };

export async function getAttentionSummary(ctx: TenantContext): Promise<AttentionSummary> {
  const showOrders = can(ctx, "orders.view");
  const showStock = can(ctx, "inventory.view");
  if (!showOrders && !showStock) return { pendingOrders: null, attentionOrders: null, lowStock: null };
  const tenantId = ctx.tenantId;
  return withTenant(tenantId, async (tx) => {
    const pendingOrders = showOrders ? await tx.order.count({ where: { tenantId, status: "PENDING" } }) : null;
    const attentionOrders = showOrders ? await tx.order.count({ where: { tenantId, needsAttention: true } }) : null;
    const low = showStock
      ? await tx.$queryRaw<{ n: bigint }[]>`
          SELECT COUNT(*) AS n FROM (
            SELECT v.id
            FROM product_variants v
            JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
            LEFT JOIN inventory_balances b ON b.tenant_id = v.tenant_id AND b.variant_id = v.id
            WHERE v.tenant_id = ${tenantId}::uuid
              AND v.is_active AND p.track_inventory AND p.deleted_at IS NULL AND p.status <> 'ARCHIVED'
            GROUP BY v.id
            HAVING COALESCE(SUM(b.on_hand - b.reserved), 0) <= ${LOW_STOCK_THRESHOLD}
          ) s`
      : null;
    return { pendingOrders, attentionOrders, lowStock: low ? Number(low[0]?.n ?? 0) : null };
  });
}

/**
 * Paid sales per day for the dashboard chart: the last `days` days ending
 * today (Asia/Jakarta calendar days), same "paid sales" definition as above.
 * Days without sales are returned with zero so the series is continuous.
 */
export type DailySales = { date: string; paidSales: number; paidOrders: number }[];

export async function getDailySales(ctx: TenantContext, days = 14, now = new Date()): Promise<DailySales> {
  authorize(ctx, "reports.view");
  const tenantId = ctx.tenantId;
  const rows = await withTenant(tenantId, (tx) => tx.$queryRaw<{ day: string; sales: bigint | null; orders: bigint }[]>`
    SELECT to_char((o.placed_at AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS day,
           SUM(o.total) AS sales, COUNT(*) AS orders
    FROM orders o
    WHERE o.tenant_id = ${tenantId}::uuid
      AND o.payment_status = 'PAID' AND o.status <> 'CANCELLED'
      AND o.placed_at >= ${new Date(now.getTime() - (days + 1) * DAY_MS)}
    GROUP BY 1`);
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" });
  const out: DailySales = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = fmt.format(new Date(now.getTime() - i * DAY_MS));
    const r = byDay.get(date);
    out.push({ date, paidSales: r ? Number(r.sales ?? 0) : 0, paidOrders: r ? Number(r.orders) : 0 });
  }
  return out;
}
