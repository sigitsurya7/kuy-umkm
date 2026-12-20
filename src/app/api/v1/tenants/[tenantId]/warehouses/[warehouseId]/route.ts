import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { warehouseInputSchema } from "@/server/modules/inventory/schemas";
import { updateWarehouse } from "@/server/modules/inventory/warehouse.service";

export async function PUT(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/warehouses/[warehouseId]">) {
  return handle(req, async () => {
    const { tenantId, warehouseId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const input = await parseJson(req, warehouseInputSchema);
    return ok({ warehouse: await updateWarehouse(ctx, routeId(warehouseId, "Gudang"), input, requestMeta(req)) });
  });
}
