import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";
import { AppError, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { adminAudit, authorizeAdmin, type AdminContext } from "./admin-context";
import type { UserListQuery } from "./schemas";

const PAGE_SIZE = 25;

export type UserRow = {
  id: string;
  email: string;
  name: string;
  status: "ACTIVE" | "DISABLED";
  platformRole: "SUPER_ADMIN" | "SUPPORT" | null;
  memberships: { tenantId: string; slug: string; role: string }[];
  lastLoginAt: Date | null;
  createdAt: Date;
};

export async function listUsers(admin: AdminContext, query: UserListQuery) {
  authorizeAdmin(admin, "view");
  const db = systemDb();
  const where: Prisma.UserWhereInput = {
    ...(query.status && { status: query.status }),
    ...(query.q && {
      OR: [{ email: { contains: query.q.toLowerCase() } }, { name: { contains: query.q, mode: "insensitive" } }],
    }),
  };
  const total = await db.user.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const rows = await db.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      platformAdmin: { select: { role: true } },
      memberships: { orderBy: { createdAt: "asc" }, select: { role: true, tenant: { select: { id: true, slug: true } } } },
    },
  });
  return {
    rows: rows.map(
      (u): UserRow => ({
        id: u.id,
        email: u.email,
        name: u.name,
        status: u.status,
        platformRole: u.platformAdmin?.role ?? null,
        memberships: u.memberships.map((m) => ({ tenantId: m.tenant.id, slug: m.tenant.slug, role: m.role })),
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
      }),
    ),
    total,
    page,
    pageCount,
  };
}

/**
 * Disabling a user revokes every session at once (access tokens are checked
 * against the session on each request) and blocks future logins. Their
 * tenant memberships stay, so re-enabling restores access unchanged.
 * Platform admins cannot be disabled here: remove the admin role first
 * (scripts/platform-admin.ts), so one admin cannot lock out another.
 */
export async function setUserStatus(admin: AdminContext, userId: string, status: "ACTIVE" | "DISABLED", reason: string, meta: RequestMeta) {
  authorizeAdmin(admin, "manage");
  if (userId === admin.userId) throw new AppError("CONFLICT", "Anda tidak dapat mengubah status akun Anda sendiri.");
  await systemDb().$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true, platformAdmin: { select: { role: true } } } });
    if (!user) throw notFound("Pengguna");
    if (user.platformAdmin) throw new AppError("CONFLICT", "Akun admin platform tidak dapat dinonaktifkan dari sini.");
    if (user.status === status) return;
    await tx.user.update({ where: { id: userId }, data: { status } });
    if (status === "DISABLED") {
      await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "user_disabled" } });
    }
    await recordAudit(
      tx,
      adminAudit(admin, status === "DISABLED" ? "user.disabled" : "user.enabled", { entityType: "user", entityId: userId }, { reason }, meta),
    );
  });
}
