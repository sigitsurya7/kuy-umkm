import "server-only";
import { withTenant } from "@/server/db/tenant-tx";
import { notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { assertTenantMedia, mediaUrl } from "@/server/modules/media/media.service";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { openingHoursSchema, socialLinksSchema, type UpdateProfileInput } from "./schemas";

export type BusinessProfileView = Omit<UpdateProfileInput, "latitude" | "longitude"> & {
  latitude: number | null;
  longitude: number | null;
  logo: { id: string; url: string } | null;
  cover: { id: string; url: string } | null;
  updatedAt: Date;
};

/** Readable by any member: the profile is the business's public identity. */
export async function getBusinessProfile(ctx: TenantContext): Promise<BusinessProfileView> {
  return withTenant(ctx.tenantId, async (tx) => {
    const p = await tx.businessProfile.findUnique({
      where: { tenantId: ctx.tenantId },
      include: { logo: { select: { id: true, objectKey: true } }, cover: { select: { id: true, objectKey: true } } },
    });
    if (!p) throw notFound("Profil bisnis");
    return {
      name: p.name,
      tagline: p.tagline,
      description: p.description,
      category: p.category as UpdateProfileInput["category"],
      logoMediaId: p.logoMediaId,
      coverMediaId: p.coverMediaId,
      phone: p.phone,
      whatsappNumber: p.whatsappNumber,
      email: p.email,
      addressLine: p.addressLine,
      city: p.city,
      province: p.province,
      postalCode: p.postalCode,
      latitude: p.latitude ? Number(p.latitude) : null,
      longitude: p.longitude ? Number(p.longitude) : null,
      // Stored JSON is re-validated on read; malformed data degrades to empty.
      socialLinks: socialLinksSchema.catch({}).parse(p.socialLinks),
      openingHours: openingHoursSchema.catch([]).parse(p.openingHours),
      serviceAreas: p.serviceAreas,
      timezone: p.timezone as UpdateProfileInput["timezone"],
      logo: p.logo ? { id: p.logo.id, url: mediaUrl(p.logo.objectKey) } : null,
      cover: p.cover ? { id: p.cover.id, url: mediaUrl(p.cover.objectKey) } : null,
      updatedAt: p.updatedAt,
    };
  });
}

export async function updateBusinessProfile(ctx: TenantContext, input: UpdateProfileInput, meta: RequestMeta) {
  authorize(ctx, "business.update");
  await withTenant(ctx.tenantId, async (tx) => {
    await assertTenantMedia(tx, ctx.tenantId, [input.logoMediaId, input.coverMediaId].filter((x): x is string => !!x));
    const before = await tx.businessProfile.findUnique({ where: { tenantId: ctx.tenantId } });
    if (!before) throw notFound("Profil bisnis");

    await tx.businessProfile.update({
      where: { tenantId: ctx.tenantId },
      data: {
        ...input,
        serviceAreas: [...new Set(input.serviceAreas)],
        openingHours: [...input.openingHours].sort((a, b) => a.day - b.day),
      },
    });

    const changed = (Object.keys(input) as (keyof UpdateProfileInput)[]).filter(
      (k) => JSON.stringify(before[k as keyof typeof before] ?? null) !== JSON.stringify(input[k] ?? null),
    );
    await recordAudit(tx, {
      tenantId: ctx.tenantId,
      actorType: "USER",
      actorUserId: ctx.userId,
      action: "business_profile.updated",
      entityType: "business_profile",
      entityId: ctx.tenantId,
      metadata: { fields: changed },
      meta,
    });
  });
}
