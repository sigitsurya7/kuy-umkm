import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { isUniqueViolation } from "@/server/db/errors";
import { withTenant } from "@/server/db/tenant-tx";
import { conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { PAGE_SIZE } from "@/server/modules/shared/schemas";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import type { CustomerInput } from "./schemas";

export type CustomerView = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  addressLine: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  notes: string | null;
  createdAt: Date;
};

const select = {
  id: true,
  name: true,
  phone: true,
  email: true,
  addressLine: true,
  city: true,
  province: true,
  postalCode: true,
  notes: true,
  createdAt: true,
} satisfies Prisma.CustomerSelect;

export async function listCustomers(ctx: TenantContext, query: { page: number; q: string }) {
  authorize(ctx, "customers.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const digits = query.q.replace(/\D/g, "");
    const where: Prisma.CustomerWhereInput = {
      tenantId: ctx.tenantId,
      deletedAt: null,
      ...(query.q && {
        OR: [
          { name: { contains: query.q, mode: "insensitive" } },
          { email: { contains: query.q, mode: "insensitive" } },
          // Phones are stored as 62…; "0812…" should match "62812…".
          ...(digits.length >= 3 ? [{ phone: { contains: digits.replace(/^0/, "") } }] : []),
        ],
      }),
    };
    const total = await tx.customer.count({ where });
    const rows = await tx.customer.findMany({ where, select, orderBy: { name: "asc" }, skip: (query.page - 1) * PAGE_SIZE, take: PAGE_SIZE });
    return { rows: rows satisfies CustomerView[], total, page: query.page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
  });
}

export async function getCustomer(ctx: TenantContext, id: string): Promise<CustomerView> {
  authorize(ctx, "customers.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const c = await tx.customer.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: null }, select });
    if (!c) throw notFound("Pelanggan");
    return c;
  });
}

function phoneConflict(error: unknown): never {
  if (isUniqueViolation(error)) throw conflict("Nomor telepon ini sudah dipakai pelanggan lain.");
  throw error;
}

export async function createCustomer(ctx: TenantContext, input: CustomerInput, meta: RequestMeta) {
  authorize(ctx, "customers.manage");
  try {
    return await withTenant(ctx.tenantId, async (tx) => {
      const c = await tx.customer.create({ data: { tenantId: ctx.tenantId, ...input }, select: { id: true } });
      await recordAudit(tx, audit(ctx, "customer.created", c.id, meta));
      return c;
    });
  } catch (error) {
    phoneConflict(error);
  }
}

export async function updateCustomer(ctx: TenantContext, id: string, input: CustomerInput, meta: RequestMeta) {
  authorize(ctx, "customers.manage");
  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const { count } = await tx.customer.updateMany({ where: { id, tenantId: ctx.tenantId, deletedAt: null }, data: input });
      if (count === 0) throw notFound("Pelanggan");
      await recordAudit(tx, audit(ctx, "customer.updated", id, meta));
    });
  } catch (error) {
    phoneConflict(error);
  }
}

/** Soft delete: future orders keep their snapshot of the customer's details. */
export async function deleteCustomer(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "customers.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const { count } = await tx.customer.updateMany({
      where: { id, tenantId: ctx.tenantId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (count === 0) throw notFound("Pelanggan");
    await recordAudit(tx, audit(ctx, "customer.deleted", id, meta));
  });
}

function audit(ctx: TenantContext, action: string, entityId: string, meta: RequestMeta) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType: "customer", entityId, meta };
}
