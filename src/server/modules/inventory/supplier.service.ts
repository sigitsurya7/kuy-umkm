import "server-only";
import { withTenant } from "@/server/db/tenant-tx";
import { conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import type { SupplierInput } from "./schemas";

export type SupplierView = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  purchaseOrderCount: number;
};

export async function listSuppliers(ctx: TenantContext, opts: { activeOnly?: boolean } = {}): Promise<SupplierView[]> {
  authorize(ctx, "purchasing.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.supplier.findMany({
      where: { tenantId: ctx.tenantId, ...(opts.activeOnly && { isActive: true }) },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: { _count: { select: { purchaseOrders: true } } },
    });
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      contactName: s.contactName,
      phone: s.phone,
      email: s.email,
      address: s.address,
      notes: s.notes,
      isActive: s.isActive,
      purchaseOrderCount: s._count.purchaseOrders,
    }));
  });
}

export async function createSupplier(ctx: TenantContext, input: SupplierInput, meta: RequestMeta) {
  authorize(ctx, "purchasing.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const s = await tx.supplier.create({ data: { tenantId: ctx.tenantId, ...input } });
    await recordAudit(tx, audit(ctx, "supplier.created", s.id, { name: s.name }, meta));
    return { id: s.id };
  });
}

export async function updateSupplier(ctx: TenantContext, id: string, input: SupplierInput, meta: RequestMeta) {
  authorize(ctx, "purchasing.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const { count } = await tx.supplier.updateMany({ where: { id, tenantId: ctx.tenantId }, data: input });
    if (count === 0) throw notFound("Pemasok");
    await recordAudit(tx, audit(ctx, "supplier.updated", id, { name: input.name }, meta));
  });
}

/** Suppliers with purchase history are kept for the record; deactivate them instead. */
export async function deleteSupplier(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "purchasing.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const s = await tx.supplier.findFirst({
      where: { id, tenantId: ctx.tenantId },
      include: { _count: { select: { purchaseOrders: true } } },
    });
    if (!s) throw notFound("Pemasok");
    if (s._count.purchaseOrders > 0) {
      throw conflict("Pemasok ini memiliki riwayat pembelian. Nonaktifkan saja agar riwayatnya tetap tersimpan.");
    }
    await tx.supplier.delete({ where: { id } });
    await recordAudit(tx, audit(ctx, "supplier.deleted", id, { name: s.name }, meta));
  });
}

function audit(ctx: TenantContext, action: string, entityId: string, metadata: Record<string, string>, meta: RequestMeta) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType: "supplier", entityId, metadata, meta };
}
