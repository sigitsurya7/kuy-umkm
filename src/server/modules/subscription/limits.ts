import "server-only";
import type { TenantTx } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { entitlementsSchema, type Entitlements } from "./entitlements";

/**
 * The tenant's current plan entitlements. No subscription or malformed
 * entitlements fail closed with a clear message. Must run inside the same
 * transaction as the change it guards.
 */
export async function loadEntitlements(tx: TenantTx, tenantId: string): Promise<Entitlements> {
  const sub = await tx.tenantSubscription.findUnique({
    where: { tenantId },
    select: { plan: { select: { entitlements: true } } },
  });
  const parsed = entitlementsSchema.safeParse(sub?.plan.entitlements);
  if (!sub || !parsed.success) {
    throw new AppError("FORBIDDEN", "Paket langganan tidak ditemukan. Hubungi dukungan platform.");
  }
  return parsed.data;
}

/**
 * Checks a plan limit before creating a resource. `current` is the count
 * before the insert.
 */
export async function assertWithinPlanLimit(
  tx: TenantTx,
  tenantId: string,
  limit: keyof Pick<Entitlements, "maxProducts" | "maxWarehouses" | "maxStaff">,
  current: number,
  label: string,
): Promise<void> {
  const max = (await loadEntitlements(tx, tenantId))[limit];
  if (max !== null && current >= max) {
    throw new AppError("FORBIDDEN", `Batas ${label} pada paket Anda (${max}) sudah tercapai.`, { reason: "PLAN_LIMIT" });
  }
}

const FEATURE_LABELS = { customDomain: "Domain sendiri", onlinePayments: "Pembayaran online" } as const;

/** Rejects use of a feature the tenant's plan does not include. */
export async function assertFeature(tx: TenantTx, tenantId: string, feature: keyof typeof FEATURE_LABELS): Promise<void> {
  if (!(await loadEntitlements(tx, tenantId))[feature]) {
    throw new AppError("FORBIDDEN", `${FEATURE_LABELS[feature]} tidak termasuk dalam paket Anda.`, { reason: "PLAN_FEATURE" });
  }
}
