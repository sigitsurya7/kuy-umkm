import "server-only";
import type { TenantTx } from "@/server/db/tenant-tx";

/**
 * Records a permanent redirect for a storefront path whose slug changed,
 * keeping redirects one hop long:
 *   - the new path is live again, so any redirect *from* it is removed;
 *   - redirects that pointed at the old path now point at the new one;
 *   - old path → new path is added (or updated).
 */
export async function recordPathChange(tx: TenantTx, tenantId: string, fromPath: string, toPath: string) {
  if (fromPath === toPath) return;
  await tx.urlRedirect.deleteMany({ where: { tenantId, fromPath: toPath } });
  await tx.urlRedirect.updateMany({ where: { tenantId, toPath: fromPath }, data: { toPath } });
  await tx.urlRedirect.upsert({
    where: { tenantId_fromPath: { tenantId, fromPath } },
    create: { tenantId, fromPath, toPath, statusCode: 301 },
    update: { toPath, statusCode: 301 },
  });
}

/** A path that no longer exists: nothing should redirect to it. */
export async function removeRedirectsTo(tx: TenantTx, tenantId: string, path: string) {
  await tx.urlRedirect.deleteMany({ where: { tenantId, toPath: path } });
}
