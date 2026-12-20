import "server-only";
import { isUniqueViolation } from "@/server/db/errors";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { conflict, forbidden, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { assertWithinPlanLimit } from "@/server/modules/subscription/limits";
import { authorize, can, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import type { WarehouseInput } from "./schemas";

export type WarehouseView = {
  id: string;
  code: string;
  name: string;
  addressLine: string | null;
  city: string | null;
  isDefault: boolean;
  isActive: boolean;
  unitsOnHand: number;
};

/** Needed to view stock, manage warehouses, and choose the receiving warehouse of a purchase. */
export async function listWarehouses(ctx: TenantContext, opts: { activeOnly?: boolean } = {}): Promise<WarehouseView[]> {
  if (!(["inventory.view", "warehouses.manage", "purchasing.manage"] as const).some((p) => can(ctx, p))) throw forbidden();
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.warehouse.findMany({
      where: { tenantId: ctx.tenantId, ...(opts.activeOnly && { isActive: true }) },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    });
    const sums = await tx.inventoryBalance.groupBy({ by: ["warehouseId"], where: { tenantId: ctx.tenantId }, _sum: { onHand: true } });
    const onHand = new Map(sums.map((s) => [s.warehouseId, s._sum.onHand ?? 0]));
    return rows.map((w) => ({
      id: w.id,
      code: w.code,
      name: w.name,
      addressLine: w.addressLine,
      city: w.city,
      isDefault: w.isDefault,
      isActive: w.isActive,
      unitsOnHand: onHand.get(w.id) ?? 0,
    }));
  });
}

async function clearOtherDefault(tx: TenantTx, tenantId: string, keepId: string) {
  await tx.warehouse.updateMany({ where: { tenantId, isDefault: true, id: { not: keepId } }, data: { isDefault: false } });
}

export async function createWarehouse(ctx: TenantContext, input: WarehouseInput, meta: RequestMeta) {
  authorize(ctx, "warehouses.manage");
  try {
    return await withTenant(ctx.tenantId, async (tx) => {
      const count = await tx.warehouse.count({ where: { tenantId: ctx.tenantId } });
      await assertWithinPlanLimit(tx, ctx.tenantId, "maxWarehouses", count, "jumlah gudang");
      // The first warehouse is the default one.
      const isDefault = count === 0 || input.isDefault;
      const w = await tx.warehouse.create({
        data: { tenantId: ctx.tenantId, ...input, isDefault: false, isActive: count === 0 ? true : input.isActive },
      });
      if (isDefault) {
        await clearOtherDefault(tx, ctx.tenantId, w.id);
        await tx.warehouse.update({ where: { id: w.id }, data: { isDefault: true, isActive: true } });
      }
      await recordAudit(tx, audit(ctx, "warehouse.created", w.id, { code: w.code }, meta));
      return { id: w.id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("Kode gudang sudah dipakai.", { field: "code" });
    throw error;
  }
}

export async function updateWarehouse(ctx: TenantContext, id: string, input: WarehouseInput, meta: RequestMeta) {
  authorize(ctx, "warehouses.manage");
  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const before = await tx.warehouse.findFirst({ where: { id, tenantId: ctx.tenantId } });
      if (!before) throw notFound("Gudang");
      if (before.isDefault && !input.isDefault) {
        throw conflict("Pilih gudang lain sebagai gudang utama terlebih dahulu.", { field: "isDefault" });
      }
      if (input.isDefault && !input.isActive) throw conflict("Gudang utama harus aktif.", { field: "isActive" });
      if (before.isActive && !input.isActive) {
        const holding = await tx.inventoryBalance.count({
          where: { tenantId: ctx.tenantId, warehouseId: id, OR: [{ onHand: { gt: 0 } }, { reserved: { gt: 0 } }] },
        });
        if (holding) throw conflict("Gudang masih berisi stok. Pindahkan atau sesuaikan stok sebelum menonaktifkan.", { field: "isActive" });
      }
      if (input.isDefault) await clearOtherDefault(tx, ctx.tenantId, id);
      await tx.warehouse.update({ where: { id }, data: input });
      await recordAudit(tx, audit(ctx, "warehouse.updated", id, { code: input.code, isActive: input.isActive }, meta));
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("Kode gudang sudah dipakai.", { field: "code" });
    throw error;
  }
}

function audit(ctx: TenantContext, action: string, entityId: string, metadata: Record<string, string | boolean>, meta: RequestMeta) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType: "warehouse", entityId, metadata, meta };
}
