import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, conflict, forbidden, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { canAssignRole, type TenantRole } from "@/server/modules/authorization/permissions";
import { assertWithinPlanLimit } from "@/server/modules/subscription/limits";
import type { AddMemberInput, UpdateMemberInput } from "./schemas";
import { authorize, type TenantContext } from "./tenant-context";

export type MemberView = {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: TenantRole;
  permissions: string[];
  joinedAt: Date;
};

const memberSelect = {
  id: true,
  userId: true,
  role: true,
  permissions: true,
  createdAt: true,
  user: { select: { name: true, email: true } },
} satisfies Prisma.TenantMemberSelect;

type MemberRow = Prisma.TenantMemberGetPayload<{ select: typeof memberSelect }>;

const toView = (m: MemberRow): MemberView => ({
  id: m.id,
  userId: m.userId,
  name: m.user.name,
  email: m.user.email,
  role: m.role,
  permissions: m.permissions,
  joinedAt: m.createdAt,
});

export async function listMembers(ctx: TenantContext): Promise<MemberView[]> {
  authorize(ctx, "members.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.tenantMember.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: memberSelect,
    });
    return rows.map(toView);
  });
}

export async function addMember(ctx: TenantContext, input: AddMemberInput, meta: RequestMeta): Promise<MemberView> {
  authorize(ctx, "members.manage");
  if (!canAssignRole(ctx.role, input.role)) throw forbidden("Peran Anda tidak dapat menambahkan anggota dengan peran ini.");

  // Users outside the tenant are invisible to the tenant connection (RLS), so the
  // lookup by email goes through identity. Only the id leaves this query.
  const user = await systemDb().user.findUnique({ where: { email: input.email }, select: { id: true, status: true } });
  if (!user || user.status !== "ACTIVE") {
    throw new AppError(
      "NOT_FOUND",
      "Belum ada akun aktif dengan email ini. Minta orang tersebut mendaftar terlebih dahulu, lalu tambahkan kembali.",
      { field: "email" },
    );
  }

  try {
    return await withTenant(ctx.tenantId, async (tx) => {
      // maxStaff counts members other than owners (added members are never owners).
      const staff = await tx.tenantMember.count({ where: { tenantId: ctx.tenantId, role: { not: "OWNER" } } });
      await assertWithinPlanLimit(tx, ctx.tenantId, "maxStaff", staff, "jumlah anggota tim");
      const created = await tx.tenantMember.create({
        data: { tenantId: ctx.tenantId, userId: user.id, role: input.role, permissions: input.permissions },
        select: memberSelect,
      });
      await audit(tx, ctx, "member.added", created.id, { role: input.role, permissions: input.permissions }, meta);
      return toView(created);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw conflict("Orang ini sudah menjadi anggota bisnis Anda.", { field: "email" });
    }
    throw error;
  }
}

export async function updateMember(
  ctx: TenantContext,
  memberId: string,
  input: UpdateMemberInput,
  meta: RequestMeta,
): Promise<MemberView> {
  authorize(ctx, "members.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const target = await findMember(tx, ctx, memberId);
    assertCanManage(ctx, target.userId, target.role);
    if (!canAssignRole(ctx.role, input.role)) throw forbidden("Peran Anda tidak dapat memberikan peran ini.");
    if (target.role === "OWNER" && input.role !== "OWNER") await assertAnotherOwner(tx, ctx, target.id);

    const updated = await tx.tenantMember.update({
      where: { id: target.id },
      data: { role: input.role, permissions: input.permissions },
      select: memberSelect,
    });
    await audit(
      tx,
      ctx,
      "member.updated",
      target.id,
      { from: { role: target.role, permissions: target.permissions }, to: { role: input.role, permissions: input.permissions } },
      meta,
    );
    return toView(updated);
  });
}

export async function removeMember(ctx: TenantContext, memberId: string, meta: RequestMeta): Promise<void> {
  authorize(ctx, "members.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const target = await findMember(tx, ctx, memberId);
    assertCanManage(ctx, target.userId, target.role);
    if (target.role === "OWNER") await assertAnotherOwner(tx, ctx, target.id);
    await tx.tenantMember.delete({ where: { id: target.id } });
    await audit(tx, ctx, "member.removed", target.id, { userId: target.userId, role: target.role }, meta);
  });
}

async function findMember(tx: TenantTx, ctx: TenantContext, memberId: string) {
  const member = await tx.tenantMember.findFirst({
    where: { id: memberId, tenantId: ctx.tenantId },
    select: { id: true, userId: true, role: true, permissions: true },
  });
  if (!member) throw notFound("Anggota");
  return member;
}

function assertCanManage(ctx: TenantContext, targetUserId: string, targetRole: TenantRole) {
  if (targetUserId === ctx.userId) throw forbidden("Anda tidak dapat mengubah atau menghapus keanggotaan Anda sendiri.");
  if (!canAssignRole(ctx.role, targetRole)) throw forbidden("Peran Anda tidak dapat mengelola anggota ini.");
}

async function assertAnotherOwner(tx: TenantTx, ctx: TenantContext, excludingMemberId: string) {
  const owners = await tx.tenantMember.count({
    where: { tenantId: ctx.tenantId, role: "OWNER", id: { not: excludingMemberId } },
  });
  if (owners === 0) throw conflict("Bisnis harus memiliki minimal satu pemilik.");
}

function audit(
  tx: TenantTx,
  ctx: TenantContext,
  action: string,
  memberId: string,
  metadata: Prisma.InputJsonObject,
  meta: RequestMeta,
) {
  return recordAudit(tx, {
    tenantId: ctx.tenantId,
    actorType: "USER",
    actorUserId: ctx.userId,
    action,
    entityType: "tenant_member",
    entityId: memberId,
    metadata,
    meta,
  });
}
