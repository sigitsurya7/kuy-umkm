import "server-only";
import type { PlatformRole } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";
import { forbidden } from "@/server/errors";
import type { AuditEntry, RequestMeta } from "@/server/modules/audit/audit.service";

/**
 * Platform administration is a separate identity layer: a row in
 * platform_admins, never a tenant membership. Being OWNER of every tenant
 * grants nothing here, and being a platform admin grants nothing inside a
 * tenant dashboard.
 *
 *   SUPER_ADMIN — everything below plus changes (suspend, plans, users).
 *   SUPPORT     — read-only: tenants, users, usage, audit events.
 */
export type AdminContext = Readonly<{ userId: string; email: string; role: PlatformRole }>;

export type AdminAbility = "view" | "manage";

/** Loads the admin identity for a signed-in user; null when the user is not a platform admin. */
export async function loadAdminContext(userId: string): Promise<AdminContext | null> {
  const row = await systemDb().platformAdmin.findUnique({
    where: { userId },
    select: { role: true, user: { select: { email: true, status: true } } },
  });
  if (!row || row.user.status !== "ACTIVE") return null;
  return Object.freeze({ userId, email: row.user.email, role: row.role });
}

export function canAdmin(admin: AdminContext, ability: AdminAbility): boolean {
  return ability === "view" || admin.role === "SUPER_ADMIN";
}

export function authorizeAdmin(admin: AdminContext, ability: AdminAbility): void {
  if (!canAdmin(admin, ability)) throw forbidden("Peran admin Anda hanya dapat melihat data.");
}

/** Audit entry for a platform action. `tenantId` is set when the action concerns one tenant. */
export function adminAudit(
  admin: AdminContext,
  action: string,
  target: { tenantId?: string | null; entityType: string; entityId: string },
  metadata: AuditEntry["metadata"],
  meta: RequestMeta,
): AuditEntry {
  return {
    tenantId: target.tenantId ?? null,
    actorType: "PLATFORM_ADMIN",
    actorUserId: admin.userId,
    action,
    entityType: target.entityType,
    entityId: target.entityId,
    metadata,
    meta,
  };
}
