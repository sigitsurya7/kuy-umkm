import { z } from "zod";
import { requiredText, rupiah, uuid } from "@/server/modules/shared/schemas";
import { entitlementsSchema } from "@/server/modules/subscription/entitlements";

/** Isomorphic input schemas for the platform admin area. */

const page = z.coerce.number().int().min(1).max(10_000).catch(1);
const q = z.string().trim().max(100).catch("");

export const tenantListQuery = z.object({
  page,
  q,
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional().catch(undefined),
});

export const userListQuery = z.object({
  page,
  q,
  status: z.enum(["ACTIVE", "DISABLED"]).optional().catch(undefined),
});

export const auditListQuery = z.object({
  page,
  tenantId: uuid.optional().catch(undefined),
  actorType: z.enum(["USER", "PLATFORM_ADMIN", "SYSTEM"]).optional().catch(undefined),
  /** Prefix match, e.g. "tenant." or "auth.login". */
  action: z
    .string()
    .trim()
    .max(60)
    .regex(/^[a-z_.]*$/)
    .catch(""),
});

export const suspendTenantSchema = z.object({ reason: requiredText(300, "Alasan wajib diisi.") });
export const changePlanSchema = z.object({ planId: uuid });
export const userStatusSchema = z.object({ status: z.enum(["ACTIVE", "DISABLED"]), reason: requiredText(300, "Alasan wajib diisi.") });

const planFields = {
  name: requiredText(60, "Nama paket wajib diisi."),
  priceMonthly: rupiah,
  isActive: z.boolean(),
  entitlements: entitlementsSchema,
};

export const createPlanSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Minimal 2 karakter.")
    .max(30, "Maksimal 30 karakter.")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Hanya huruf kecil, angka, dan tanda hubung."),
  ...planFields,
});
export const updatePlanSchema = z.object(planFields);

export type TenantListQuery = z.infer<typeof tenantListQuery>;
export type UserListQuery = z.infer<typeof userListQuery>;
export type AuditListQuery = z.infer<typeof auditListQuery>;
export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
