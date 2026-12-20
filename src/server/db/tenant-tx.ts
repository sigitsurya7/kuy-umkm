import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { appDb } from "./clients";

export type TenantTx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs `fn` in a transaction on the RLS-restricted connection with
 * `app.tenant_id` set for that transaction only (set_config(..., true)).
 * Every RLS policy compares tenant_id against this setting, so a query that
 * forgets its tenant filter still cannot see or write another tenant's rows.
 *
 * Callers pass a tenantId obtained from a resolved TenantContext — never from
 * a request payload.
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (tx: TenantTx) => Promise<T>,
  options?: { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number },
): Promise<T> {
  if (!UUID.test(tenantId)) throw new Error("withTenant: tenantId must be a UUID");
  return appDb().$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      return fn(tx);
    },
    { isolationLevel: options?.isolationLevel, timeout: options?.timeout ?? 10_000 },
  );
}
