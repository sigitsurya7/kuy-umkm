import type { PrismaClient } from "../src/generated/prisma/client";
import { DEFAULT_PLAN_CODE, entitlementsSchema } from "../src/server/modules/subscription/entitlements";

/**
 * Reference data required for the application to function. Idempotent.
 *
 * Pricing and plan limits are a business decision that has not been made
 * (docs/implementation-status.md → open decisions). Only the default plan
 * exists, with no limits enforced, so that tenant creation works.
 */
export async function seedReferenceData(db: PrismaClient) {
  const entitlements = entitlementsSchema.parse({
    maxProducts: null,
    maxStaff: null,
    maxWarehouses: null,
    customDomain: true,
    onlinePayments: true,
  });
  await db.plan.upsert({
    where: { code: DEFAULT_PLAN_CODE },
    update: {},
    create: { code: DEFAULT_PLAN_CODE, name: "Gratis", priceMonthly: 0, entitlements },
  });
}
