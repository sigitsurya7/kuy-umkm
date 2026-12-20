import "server-only";
import { env } from "@/server/config/env";
import { systemDb } from "@/server/db/clients";
import { classifyHost } from "./hostname";

export type ResolvedStorefront = {
  tenantId: string;
  /** The normalized host the request arrived on. */
  hostname: string;
  /** The tenant's primary host; canonical URLs and sitemaps always use this. */
  primaryHostname: string;
  isPrimary: boolean;
};

/**
 * Maps a request Host to a tenant for public storefront rendering.
 *
 * Only hostnames registered in tenant_domains with status ACTIVE resolve, and
 * only for ACTIVE tenants. Anything else — unknown, pending verification,
 * failed, disabled, malformed, the app host itself — returns null, and the
 * caller must respond 404. There is no fallback tenant.
 */
export async function resolveStorefrontHost(rawHost: string | null | undefined): Promise<ResolvedStorefront | null> {
  const e = env();
  const cls = classifyHost(rawHost, { appHost: e.PLATFORM_APP_HOST, rootDomain: e.PLATFORM_ROOT_DOMAIN });
  if (cls.kind !== "platform-subdomain" && cls.kind !== "custom") return null;

  const domain = await systemDb().tenantDomain.findFirst({
    where: { hostname: cls.hostname, status: "ACTIVE" },
    select: {
      tenantId: true,
      hostname: true,
      status: true,
      isPrimary: true,
      tenant: {
        select: {
          status: true,
          domains: { where: { isPrimary: true, status: "ACTIVE" }, select: { hostname: true }, take: 1 },
        },
      },
    },
  });
  if (!domain || domain.status !== "ACTIVE" || domain.tenant.status !== "ACTIVE") return null;

  return {
    tenantId: domain.tenantId,
    hostname: domain.hostname,
    primaryHostname: domain.tenant.domains[0]?.hostname ?? domain.hostname,
    isPrimary: domain.isPrimary,
  };
}
