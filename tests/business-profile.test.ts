import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectDb } from "@/server/db/clients";
import { AppError } from "@/server/errors";
import { getBusinessProfile, updateBusinessProfile } from "@/server/modules/business/profile.service";
import { updateProfileSchema } from "@/server/modules/business/schemas";
import { addMember } from "@/server/modules/tenancy/member.service";
import { contextFor, createTenantWithOwner, createUser, meta } from "./support/fixtures";

describe("business profile", () => {
  let t: Awaited<ReturnType<typeof createTenantWithOwner>>;
  beforeAll(async () => {
    t = await createTenantWithOwner("profil");
  });
  afterAll(disconnectDb);

  it("accepts a partial set of social links and normalizes phone numbers", async () => {
    const input = updateProfileSchema.parse({
      name: "Kedai Kopi",
      timezone: "Asia/Makassar",
      whatsappNumber: "0812-3456-7890",
      socialLinks: { instagram: "https://instagram.com/kedai", tiktok: "" },
      openingHours: [{ day: 1, opens: "08:00", closes: "17:00" }],
    });
    await updateBusinessProfile(t.ctx, input, meta);
    const p = await getBusinessProfile(t.ctx);
    expect(p.whatsappNumber).toBe("6281234567890");
    expect(p.socialLinks).toEqual({ instagram: "https://instagram.com/kedai" });
    expect(p.timezone).toBe("Asia/Makassar");
  });

  it("rejects non-https links, invalid hours and half coordinates", () => {
    const base = { name: "X", timezone: "Asia/Jakarta" };
    expect(updateProfileSchema.safeParse({ ...base, socialLinks: { instagram: "javascript:alert(1)" } }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ ...base, openingHours: [{ day: 1, opens: "17:00", closes: "08:00" }] }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ ...base, latitude: -6.9 }).success).toBe(false);
  });

  it("requires business.update to edit", async () => {
    const staffUser = await createUser("Staf Profil");
    await addMember(t.ctx, { email: staffUser.email, role: "STAFF", permissions: ["products.view"] }, meta);
    const staff = await contextFor(staffUser.id, t.tenant.id);
    await expect(getBusinessProfile(staff)).resolves.toBeTruthy();
    const error = await updateBusinessProfile(staff, updateProfileSchema.parse({ name: "Dibajak", timezone: "Asia/Jakarta" }), meta).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("FORBIDDEN");
  });
});
