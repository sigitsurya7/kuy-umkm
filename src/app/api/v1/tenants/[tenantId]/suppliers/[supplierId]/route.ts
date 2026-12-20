import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { supplierInputSchema } from "@/server/modules/inventory/schemas";
import { deleteSupplier, updateSupplier } from "@/server/modules/inventory/supplier.service";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/suppliers/[supplierId]">;

export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, supplierId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const input = await parseJson(req, supplierInputSchema);
    await updateSupplier(ctx, routeId(supplierId, "Pemasok"), input, requestMeta(req));
    return ok({ updated: true });
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, supplierId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await deleteSupplier(ctx, routeId(supplierId, "Pemasok"), requestMeta(req));
    return ok({ deleted: true });
  });
}
