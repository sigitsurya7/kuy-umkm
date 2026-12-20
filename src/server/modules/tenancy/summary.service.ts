import "server-only";
import { env } from "@/server/config/env";
import { withTenant } from "@/server/db/tenant-tx";
import { storefrontOrigin } from "@/server/modules/seo/seo";
import type { TenantContext } from "./tenant-context";

export type TenantSummary = {
  name: string;
  primaryHostname: string | null;
  websitePublished: boolean;
  /** Public URL of the primary host (null without an active primary domain). */
  websiteUrl: string | null;
  memberCount: number;
  planName: string | null;
  profileCompleteness: { filled: number; total: number; missing: string[] };
};

/** Profile fields that customers and search engines rely on (see docs/seo-geo.md). */
const PROFILE_FIELDS = [
  ["description", "Deskripsi bisnis"],
  ["category", "Kategori bisnis"],
  ["logoMediaId", "Logo"],
  ["whatsappNumber", "Nomor WhatsApp"],
  ["email", "Email bisnis"],
  ["addressLine", "Alamat"],
  ["city", "Kota"],
] as const;

export async function getTenantSummary(ctx: TenantContext): Promise<TenantSummary> {
  return withTenant(ctx.tenantId, async (tx) => {
    const profile = await tx.businessProfile.findUnique({ where: { tenantId: ctx.tenantId } });
    const primary = await tx.tenantDomain.findFirst({ where: { tenantId: ctx.tenantId, isPrimary: true, status: "ACTIVE" }, select: { hostname: true } });
    const website = await tx.website.findUnique({ where: { tenantId: ctx.tenantId }, select: { publishedRevisionId: true } });
    const memberCount = await tx.tenantMember.count({ where: { tenantId: ctx.tenantId } });
    const subscription = await tx.tenantSubscription.findUnique({ where: { tenantId: ctx.tenantId }, select: { plan: { select: { name: true } } } });
    const missing = PROFILE_FIELDS.filter(([key]) => !profile?.[key]).map(([, label]) => label);
    return {
      name: profile?.name ?? ctx.tenantName,
      primaryHostname: primary?.hostname ?? null,
      websitePublished: !!website?.publishedRevisionId,
      websiteUrl: primary ? storefrontOrigin(primary.hostname, env().STOREFRONT_PROTOCOL, env().STOREFRONT_PORT) : null,
      memberCount,
      planName: subscription?.plan.name ?? null,
      profileCompleteness: { filled: PROFILE_FIELDS.length - missing.length, total: PROFILE_FIELDS.length, missing },
    };
  });
}
