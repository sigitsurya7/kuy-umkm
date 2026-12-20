import "server-only";
import { withTenant } from "@/server/db/tenant-tx";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";

export type ActivityItem = { id: string; action: string; actorName: string | null; createdAt: Date };

export async function listRecentActivity(ctx: TenantContext, limit = 10): Promise<ActivityItem[]> {
  authorize(ctx, "audit.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const entries = await tx.auditLog.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, action: true, actorUserId: true, createdAt: true },
    });
    // Users visible to this tenant (RLS) — former members show without a name.
    const ids = [...new Set(entries.map((e) => e.actorUserId).filter((x): x is string => !!x))];
    const users = await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return entries.map((e) => ({
      id: e.id,
      action: e.action,
      actorName: e.actorUserId ? (names.get(e.actorUserId) ?? null) : null,
      createdAt: e.createdAt,
    }));
  });
}
