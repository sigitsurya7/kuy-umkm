import "server-only";
import { systemDb } from "@/server/db/clients";
import { withTenant } from "@/server/db/tenant-tx";
import { releaseReservation } from "./ledger";

/**
 * Releases reservations whose expiry has passed. Safe to run concurrently
 * (SKIP LOCKED) and repeatedly (release is idempotent). Intended to be called
 * by a scheduled job (Phase 6); returns how many were released.
 *
 * Uses the system connection only to find due reservations across tenants;
 * each release then runs in that tenant's own RLS-scoped transaction.
 */
export async function expireDueReservations(now = new Date(), batchSize = 200): Promise<number> {
  const due = await systemDb().stockReservation.findMany({
    where: { status: "ACTIVE", expiresAt: { lte: now } },
    select: { id: true, tenantId: true },
    orderBy: { expiresAt: "asc" },
    take: batchSize,
  });
  let released = 0;
  for (const r of due) {
    const done = await withTenant(r.tenantId, (tx) =>
      releaseReservation(tx, r.tenantId, r.id, "EXPIRED", { skipLocked: true }),
    );
    if (done) released++;
  }
  return released;
}
