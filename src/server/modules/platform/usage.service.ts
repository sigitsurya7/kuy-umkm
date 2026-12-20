import "server-only";
import { systemDb } from "@/server/db/clients";
import { authorizeAdmin, type AdminContext } from "./admin-context";

const DAY_MS = 24 * 60 * 60 * 1000;

export type PlatformUsage = {
  tenants: { total: number; active: number; suspended: number; new30d: number; withPublishedWebsite: number };
  users: { total: number; disabled: number; new30d: number; activeSessions: number };
  orders: { last30d: number; paidLast30d: number; paidRevenue30d: number };
  catalog: { products: number };
  media: { count: number; bytes: number };
  domains: { custom: number; customActive: number; customPending: number };
  topTenants: { id: string; slug: string; name: string; orders30d: number }[];
};

/**
 * Counts straight from the database at request time — nothing is sampled or
 * estimated. "Paid revenue" sums order totals with payment status PAID that
 * were not cancelled; it is buyer payments to tenants, not platform income.
 */
export async function getPlatformUsage(admin: AdminContext, now = new Date()): Promise<PlatformUsage> {
  authorizeAdmin(admin, "view");
  const db = systemDb();
  const since = new Date(now.getTime() - 30 * DAY_MS);

  const tenantsByStatus = await db.tenant.groupBy({ by: ["status"], _count: { _all: true } });
  const newTenants = await db.tenant.count({ where: { createdAt: { gte: since } } });
  const published = await db.website.count({ where: { publishedRevisionId: { not: null } } });
  const users = await db.user.count();
  const disabledUsers = await db.user.count({ where: { status: "DISABLED" } });
  const newUsers = await db.user.count({ where: { createdAt: { gte: since } } });
  const sessions = await db.authSession.count({ where: { revokedAt: null, expiresAt: { gt: now } } });
  const orders = await db.order.count({ where: { placedAt: { gte: since } } });
  const paid = await db.order.aggregate({
    where: { placedAt: { gte: since }, paymentStatus: "PAID", status: { not: "CANCELLED" } },
    _count: { _all: true },
    _sum: { total: true },
  });
  const products = await db.product.count({ where: { deletedAt: null } });
  const media = await db.mediaAsset.aggregate({ _count: { _all: true }, _sum: { bytes: true } });
  const domains = await db.tenantDomain.groupBy({ by: ["status"], where: { type: "CUSTOM" }, _count: { _all: true } });
  const top = await db.order.groupBy({
    by: ["tenantId"],
    where: { placedAt: { gte: since } },
    _count: { _all: true },
    orderBy: { _count: { tenantId: "desc" } },
    take: 10,
  });
  const topInfo = await db.tenant.findMany({
    where: { id: { in: top.map((t) => t.tenantId) } },
    select: { id: true, slug: true, profile: { select: { name: true } } },
  });

  const byStatus = (s: string) => tenantsByStatus.find((r) => r.status === s)?._count._all ?? 0;
  const domainCount = (s?: string) => domains.filter((d) => !s || d.status === s).reduce((n, d) => n + d._count._all, 0);
  return {
    tenants: {
      total: byStatus("ACTIVE") + byStatus("SUSPENDED"),
      active: byStatus("ACTIVE"),
      suspended: byStatus("SUSPENDED"),
      new30d: newTenants,
      withPublishedWebsite: published,
    },
    users: { total: users, disabled: disabledUsers, new30d: newUsers, activeSessions: sessions },
    orders: { last30d: orders, paidLast30d: paid._count._all, paidRevenue30d: paid._sum.total ?? 0 },
    catalog: { products },
    media: { count: media._count._all, bytes: media._sum.bytes ?? 0 },
    domains: { custom: domainCount(), customActive: domainCount("ACTIVE"), customPending: domainCount("PENDING_VERIFICATION") },
    topTenants: top.map((t) => {
      const info = topInfo.find((i) => i.id === t.tenantId);
      return { id: t.tenantId, slug: info?.slug ?? "—", name: info?.profile?.name ?? info?.slug ?? "—", orders30d: t._count._all };
    }),
  };
}
