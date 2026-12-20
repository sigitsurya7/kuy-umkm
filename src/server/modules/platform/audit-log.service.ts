import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";
import { authorizeAdmin, type AdminContext } from "./admin-context";
import type { AuditListQuery } from "./schemas";

const PAGE_SIZE = 50;

export type AuditEventRow = {
  id: string;
  createdAt: Date;
  action: string;
  actorType: "USER" | "PLATFORM_ADMIN" | "SYSTEM";
  actorEmail: string | null;
  tenant: { id: string; slug: string } | null;
  entityType: string | null;
  entityId: string | null;
  metadata: Prisma.JsonValue;
  ipAddress: string | null;
};

/**
 * Platform-wide audit trail, newest first. Entries are append-only in the
 * database; secrets are never written to them (docs/security.md), so
 * metadata can be shown as stored.
 */
export async function listAuditEvents(admin: AdminContext, query: AuditListQuery) {
  authorizeAdmin(admin, "view");
  const db = systemDb();
  const where: Prisma.AuditLogWhereInput = {
    ...(query.tenantId && { tenantId: query.tenantId }),
    ...(query.actorType && { actorType: query.actorType }),
    ...(query.action && { action: { startsWith: query.action } }),
  };
  // Counting a large append-only table exactly is slow; cap the count used for paging.
  const total = await db.auditLog.count({ where, take: 10_000 });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const rows = await db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });

  const userIds = [...new Set(rows.flatMap((r) => (r.actorUserId ? [r.actorUserId] : [])))];
  const tenantIds = [...new Set(rows.flatMap((r) => (r.tenantId ? [r.tenantId] : [])))];
  const users = await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } });
  const tenants = await db.tenant.findMany({ where: { id: { in: tenantIds } }, select: { id: true, slug: true } });

  return {
    rows: rows.map(
      (r): AuditEventRow => ({
        id: r.id,
        createdAt: r.createdAt,
        action: r.action,
        actorType: r.actorType,
        actorEmail: users.find((u) => u.id === r.actorUserId)?.email ?? null,
        tenant: tenants.find((t) => t.id === r.tenantId) ?? null,
        entityType: r.entityType,
        entityId: r.entityId,
        metadata: r.metadata,
        ipAddress: r.ipAddress,
      }),
    ),
    total,
    totalCapped: total >= 10_000,
    page,
    pageCount,
  };
}
