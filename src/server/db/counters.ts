import "server-only";
import type { TenantTx } from "./tenant-tx";

/**
 * Next value of a per-tenant sequence, e.g. nextDocumentNumber(tx, id, "PO")
 * → "PO-000001". The upsert takes a row lock, so concurrent transactions get
 * distinct numbers; a rolled-back transaction gives its number back.
 */
export async function nextDocumentNumber(tx: TenantTx, tenantId: string, prefix: string): Promise<string> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO tenant_counters (tenant_id, key, value)
    VALUES (${tenantId}::uuid, ${prefix}, 1)
    ON CONFLICT (tenant_id, key) DO UPDATE SET value = tenant_counters.value + 1
    RETURNING value`;
  return `${prefix}-${String(rows[0].value).padStart(6, "0")}`;
}
