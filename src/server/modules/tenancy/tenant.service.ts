import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { env } from "@/server/config/env";
import { systemDb } from "@/server/db/clients";
import { AppError, conflict } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { DEFAULT_PLAN_CODE } from "@/server/modules/subscription/entitlements";
import type { CreateTenantInput } from "./schemas";

/**
 * Creates a tenant with everything a usable business needs in one transaction:
 * owner membership, canonical business profile, the platform subdomain as the
 * primary (active) domain, and the default plan subscription.
 *
 * Runs on the system connection because the tenant does not exist yet, so
 * there is no tenant context to pin. The caller's identity is the owner.
 */
export async function createTenant(ownerUserId: string, input: CreateTenantInput, meta: RequestMeta) {
  const db = systemDb();
  const platformHost = `${input.slug}.${env().PLATFORM_ROOT_DOMAIN}`;

  try {
    return await db.$transaction(async (tx) => {
      const plan = await tx.plan.findUnique({ where: { code: DEFAULT_PLAN_CODE } });
      if (!plan) {
        throw new AppError("INTERNAL", "Paket default belum dikonfigurasi. Jalankan seed database.");
      }

      // Hostname uniqueness is enforced globally; a custom domain could
      // already be using the platform name only if someone registered it as custom.
      const tenant = await tx.tenant.create({ data: { slug: input.slug } });
      await tx.tenantMember.create({ data: { tenantId: tenant.id, userId: ownerUserId, role: "OWNER" } });
      await tx.businessProfile.create({ data: { tenantId: tenant.id, name: input.businessName } });
      await tx.tenantDomain.create({
        data: {
          tenantId: tenant.id,
          hostname: platformHost,
          type: "PLATFORM_SUBDOMAIN",
          // Platform subdomains are under our control: verified by construction.
          status: "ACTIVE",
          isPrimary: true,
          verifiedAt: new Date(),
        },
      });
      const now = new Date();
      await tx.tenantSubscription.create({
        data: { tenantId: tenant.id, planId: plan.id, status: "ACTIVE", currentPeriodStart: now },
      });
      await recordAudit(tx, {
        tenantId: tenant.id,
        actorType: "USER",
        actorUserId: ownerUserId,
        action: "tenant.created",
        entityType: "tenant",
        entityId: tenant.id,
        metadata: { slug: input.slug },
        meta,
      });
      return { id: tenant.id, slug: tenant.slug };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw conflict("Alamat toko ini sudah dipakai. Pilih alamat lain.", { field: "slug" });
    }
    throw error;
  }
}

export async function isSlugAvailable(slug: string): Promise<boolean> {
  const db = systemDb();
  const [tenant, domain] = await Promise.all([
    db.tenant.findUnique({ where: { slug }, select: { id: true } }),
    db.tenantDomain.findFirst({ where: { hostname: `${slug}.${env().PLATFORM_ROOT_DOMAIN}` }, select: { id: true } }),
  ]);
  return !tenant && !domain;
}
