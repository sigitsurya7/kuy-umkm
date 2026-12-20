import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";
import { AppError, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { entitlementsSchema, type Entitlements } from "@/server/modules/subscription/entitlements";
import { adminAudit, authorizeAdmin, type AdminContext } from "./admin-context";
import type { TenantListQuery } from "./schemas";

/**
 * Platform view of tenants. Uses the system connection (RLS bypass) because
 * it spans tenants by definition; every change is audited with the admin as
 * actor and the tenant id set, so the tenant's own activity log shows it too.
 */

const PAGE_SIZE = 25;
const DAY_MS = 24 * 60 * 60 * 1000;

export type TenantRow = {
  id: string;
  slug: string;
  name: string;
  status: "ACTIVE" | "SUSPENDED";
  planName: string | null;
  primaryHostname: string | null;
  ownerEmail: string | null;
  productCount: number;
  memberCount: number;
  createdAt: Date;
};

export async function listTenants(admin: AdminContext, query: TenantListQuery) {
  authorizeAdmin(admin, "view");
  const db = systemDb();
  const where: Prisma.TenantWhereInput = {
    ...(query.status && { status: query.status }),
    ...(query.q && {
      OR: [
        { slug: { contains: query.q, mode: "insensitive" } },
        { profile: { name: { contains: query.q, mode: "insensitive" } } },
        { domains: { some: { hostname: { contains: query.q.toLowerCase() } } } },
        { members: { some: { role: "OWNER", user: { email: { contains: query.q.toLowerCase() } } } } },
      ],
    }),
  };
  const total = await db.tenant.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const rows = await db.tenant.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      slug: true,
      status: true,
      createdAt: true,
      profile: { select: { name: true } },
      subscription: { select: { plan: { select: { name: true } } } },
      domains: { where: { isPrimary: true }, select: { hostname: true }, take: 1 },
      members: { where: { role: "OWNER" }, orderBy: { createdAt: "asc" }, take: 1, select: { user: { select: { email: true } } } },
      _count: { select: { products: { where: { deletedAt: null } }, members: true } },
    },
  });
  return {
    rows: rows.map(
      (t): TenantRow => ({
        id: t.id,
        slug: t.slug,
        name: t.profile?.name ?? t.slug,
        status: t.status,
        planName: t.subscription?.plan.name ?? null,
        primaryHostname: t.domains[0]?.hostname ?? null,
        ownerEmail: t.members[0]?.user.email ?? null,
        productCount: t._count.products,
        memberCount: t._count.members,
        createdAt: t.createdAt,
      }),
    ),
    total,
    page,
    pageCount,
  };
}

export type TenantUsage = {
  products: number;
  warehouses: number;
  staff: number;
  ordersTotal: number;
  orders30d: number;
  paidRevenue30d: number;
  mediaCount: number;
  mediaBytes: number;
};

export type TenantDetail = {
  id: string;
  slug: string;
  name: string;
  status: "ACTIVE" | "SUSPENDED";
  suspendedAt: Date | null;
  suspendedReason: string | null;
  createdAt: Date;
  plan: { id: string; name: string; entitlements: Entitlements | null } | null;
  members: { id: string; role: string; name: string; email: string; userStatus: string }[];
  domains: { id: string; hostname: string; type: string; status: string; isPrimary: boolean }[];
  websitePublished: boolean;
  usage: TenantUsage;
};

export async function getTenantDetail(admin: AdminContext, tenantId: string, now = new Date()): Promise<TenantDetail> {
  authorizeAdmin(admin, "view");
  const db = systemDb();
  const t = await db.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      slug: true,
      status: true,
      suspendedAt: true,
      suspendedReason: true,
      createdAt: true,
      profile: { select: { name: true } },
      subscription: { select: { plan: { select: { id: true, name: true, entitlements: true } } } },
      members: {
        orderBy: { createdAt: "asc" },
        select: { id: true, role: true, user: { select: { name: true, email: true, status: true } } },
      },
      domains: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { id: true, hostname: true, type: true, status: true, isPrimary: true } },
      website: { select: { publishedRevisionId: true } },
    },
  });
  if (!t) throw notFound("Bisnis");
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const products = await db.product.count({ where: { tenantId, deletedAt: null } });
  const warehouses = await db.warehouse.count({ where: { tenantId } });
  const ordersTotal = await db.order.count({ where: { tenantId } });
  const orders30d = await db.order.count({ where: { tenantId, placedAt: { gte: since } } });
  const revenue = await db.order.aggregate({
    where: { tenantId, placedAt: { gte: since }, paymentStatus: "PAID", status: { not: "CANCELLED" } },
    _sum: { total: true },
  });
  const media = await db.mediaAsset.aggregate({ where: { tenantId }, _count: { _all: true }, _sum: { bytes: true } });
  const entitlements = entitlementsSchema.safeParse(t.subscription?.plan.entitlements);

  return {
    id: t.id,
    slug: t.slug,
    name: t.profile?.name ?? t.slug,
    status: t.status,
    suspendedAt: t.suspendedAt,
    suspendedReason: t.suspendedReason,
    createdAt: t.createdAt,
    plan: t.subscription
      ? { id: t.subscription.plan.id, name: t.subscription.plan.name, entitlements: entitlements.success ? entitlements.data : null }
      : null,
    members: t.members.map((m) => ({ id: m.id, role: m.role, name: m.user.name, email: m.user.email, userStatus: m.user.status })),
    domains: t.domains,
    websitePublished: !!t.website?.publishedRevisionId,
    usage: {
      products,
      warehouses,
      staff: t.members.filter((m) => m.role !== "OWNER").length,
      ordersTotal,
      orders30d,
      paidRevenue30d: revenue._sum.total ?? 0,
      mediaCount: media._count._all,
      mediaBytes: media._sum.bytes ?? 0,
    },
  };
}

/**
 * Suspension takes effect on the next request everywhere: the storefront host
 * resolver only serves ACTIVE tenants (404 otherwise, which also closes the
 * storefront checkout API), and tenant contexts refuse suspended tenants
 * (dashboard and API). Payment webhooks keep being processed on purpose: a
 * buyer who already paid must still be recorded. Data is kept untouched.
 */
export async function suspendTenant(admin: AdminContext, tenantId: string, reason: string, meta: RequestMeta) {
  authorizeAdmin(admin, "manage");
  await systemDb().$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { status: true } });
    if (!t) throw notFound("Bisnis");
    if (t.status === "SUSPENDED") throw new AppError("CONFLICT", "Bisnis ini sudah ditangguhkan.");
    await tx.tenant.update({ where: { id: tenantId }, data: { status: "SUSPENDED", suspendedAt: new Date(), suspendedReason: reason } });
    await recordAudit(tx, adminAudit(admin, "tenant.suspended", { tenantId, entityType: "tenant", entityId: tenantId }, { reason }, meta));
  });
}

export async function reactivateTenant(admin: AdminContext, tenantId: string, meta: RequestMeta) {
  authorizeAdmin(admin, "manage");
  await systemDb().$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { status: true } });
    if (!t) throw notFound("Bisnis");
    if (t.status === "ACTIVE") throw new AppError("CONFLICT", "Bisnis ini sudah aktif.");
    await tx.tenant.update({ where: { id: tenantId }, data: { status: "ACTIVE", suspendedAt: null, suspendedReason: null } });
    await recordAudit(tx, adminAudit(admin, "tenant.reactivated", { tenantId, entityType: "tenant", entityId: tenantId }, {}, meta));
  });
}

/**
 * Moves a tenant to another plan. Existing resources above the new limits are
 * kept (nothing is deleted); creating more is refused until usage is below
 * the limit. Features the new plan lacks (online payments, custom domains)
 * stop working on the next request.
 */
export async function changeTenantPlan(admin: AdminContext, tenantId: string, planId: string, meta: RequestMeta) {
  authorizeAdmin(admin, "manage");
  await systemDb().$transaction(async (tx) => {
    const plan = await tx.plan.findUnique({ where: { id: planId }, select: { id: true, code: true, isActive: true } });
    if (!plan) throw notFound("Paket");
    if (!plan.isActive) throw new AppError("CONFLICT", "Paket ini tidak aktif.");
    const sub = await tx.tenantSubscription.findUnique({ where: { tenantId }, select: { planId: true, plan: { select: { code: true } } } });
    if (!sub) throw notFound("Langganan bisnis");
    if (sub.planId === plan.id) return;
    await tx.tenantSubscription.update({ where: { tenantId }, data: { planId: plan.id, status: "ACTIVE", currentPeriodStart: new Date() } });
    await recordAudit(
      tx,
      adminAudit(admin, "tenant.plan_changed", { tenantId, entityType: "tenant", entityId: tenantId }, { from: sub.plan.code, to: plan.code }, meta),
    );
  });
}
