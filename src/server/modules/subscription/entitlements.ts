import { z } from "zod";

/**
 * Shape of Plan.entitlements. Limits are enforced by the modules that own the
 * resource (e.g. catalog checks maxProducts) — enforcement is added together
 * with each module; see docs/implementation-status.md.
 *
 * `null` means unlimited.
 */
export const entitlementsSchema = z.object({
  maxProducts: z.number().int().positive().nullable(),
  maxStaff: z.number().int().nonnegative().nullable(),
  maxWarehouses: z.number().int().positive().nullable(),
  customDomain: z.boolean(),
  onlinePayments: z.boolean(),
});

export type Entitlements = z.infer<typeof entitlementsSchema>;

export const DEFAULT_PLAN_CODE = "free";
