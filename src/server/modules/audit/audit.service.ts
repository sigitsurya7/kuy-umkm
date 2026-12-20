import "server-only";
import type { Prisma } from "@/generated/prisma/client";

export type RequestMeta = { ipAddress?: string | null; userAgent?: string | null };

export type AuditEntry = {
  tenantId: string | null;
  actorType: "USER" | "PLATFORM_ADMIN" | "SYSTEM";
  actorUserId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Prisma.InputJsonObject;
  meta?: RequestMeta;
};

type AuditWriter = { auditLog: Prisma.TransactionClient["auditLog"] };

/**
 * Writes an audit entry using the caller's client/transaction so the entry
 * commits or rolls back together with the change it describes.
 * Tenant entries are written inside withTenant(); platform entries (tenantId
 * null) through the system client.
 */
export async function recordAudit(db: AuditWriter, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      tenantId: entry.tenantId,
      actorType: entry.actorType,
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      metadata: entry.metadata ?? {},
      ipAddress: entry.meta?.ipAddress ?? null,
      userAgent: entry.meta?.userAgent?.slice(0, 500) ?? null,
    },
  });
}
