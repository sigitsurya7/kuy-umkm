import { z } from "zod";
import { ALL_PERMISSIONS } from "@/server/modules/authorization/permissions";
import { emailSchema } from "@/server/modules/identity/schemas";
import { isValidSlug } from "./hostname";

export const createTenantSchema = z.object({
  businessName: z.string().trim().min(2, "Nama bisnis minimal 2 karakter.").max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidSlug, "Alamat hanya boleh huruf kecil, angka, dan tanda hubung (3–48 karakter)."),
});

const permissionEnum = z.enum(ALL_PERMISSIONS as [string, ...string[]]);

export const addMemberSchema = z
  .object({
    email: emailSchema,
    role: z.enum(["ADMIN", "STAFF"]),
    permissions: z.array(permissionEnum).max(ALL_PERMISSIONS.length).default([]),
  })
  .transform((v) => ({ ...v, permissions: v.role === "STAFF" ? [...new Set(v.permissions)] : [] }));

export const updateMemberSchema = z
  .object({
    role: z.enum(["OWNER", "ADMIN", "STAFF"]),
    permissions: z.array(permissionEnum).max(ALL_PERMISSIONS.length).default([]),
  })
  .transform((v) => ({ ...v, permissions: v.role === "STAFF" ? [...new Set(v.permissions)] : [] }));

export type CreateTenantInput = z.infer<typeof createTenantSchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
