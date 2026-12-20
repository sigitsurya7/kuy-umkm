import "server-only";
import { systemDb } from "@/server/db/clients";
import { AppError, forbidden, notFound } from "@/server/errors";
import { permissionsFor, type Permission, type TenantRole } from "@/server/modules/authorization/permissions";

/**
 * The only object business modules accept as proof of tenant access.
 * It is built from the authenticated user's membership — a tenant id or slug
 * from the URL merely selects which membership to load.
 */
export type TenantContext = Readonly<{
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  userId: string;
  memberId: string;
  role: TenantRole;
  permissions: ReadonlySet<Permission>;
}>;

export type TenantSelector = { slug: string } | { id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveTenantContext(userId: string, selector: TenantSelector): Promise<TenantContext> {
  if ("id" in selector && !UUID.test(selector.id)) throw notFound("Bisnis");

  // Membership lookup spans tenants by definition, hence the system connection.
  const member = await systemDb().tenantMember.findFirst({
    where: { userId, tenant: "slug" in selector ? { slug: selector.slug } : { id: selector.id } },
    select: {
      id: true,
      role: true,
      permissions: true,
      tenant: { select: { id: true, slug: true, status: true, profile: { select: { name: true } } } },
    },
  });

  // Same response whether the tenant does not exist or the user is not a member.
  if (!member) throw notFound("Bisnis");
  if (member.tenant.status === "SUSPENDED") {
    throw new AppError("TENANT_SUSPENDED", "Bisnis ini sedang ditangguhkan oleh platform.");
  }

  return Object.freeze({
    tenantId: member.tenant.id,
    tenantSlug: member.tenant.slug,
    tenantName: member.tenant.profile?.name ?? member.tenant.slug,
    userId,
    memberId: member.id,
    role: member.role,
    permissions: permissionsFor(member.role, member.permissions),
  });
}

export function can(ctx: TenantContext, permission: Permission): boolean {
  return ctx.permissions.has(permission);
}

export function authorize(ctx: TenantContext, permission: Permission): void {
  if (!can(ctx, permission)) throw forbidden();
}

export type MembershipSummary = { tenantId: string; slug: string; name: string; role: TenantRole; suspended: boolean };

export async function listMembershipsForUser(userId: string): Promise<MembershipSummary[]> {
  const rows = await systemDb().tenantMember.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      role: true,
      tenant: { select: { id: true, slug: true, status: true, profile: { select: { name: true } } } },
    },
  });
  return rows.map((r) => ({
    tenantId: r.tenant.id,
    slug: r.tenant.slug,
    name: r.tenant.profile?.name ?? r.tenant.slug,
    role: r.role,
    suspended: r.tenant.status === "SUSPENDED",
  }));
}
