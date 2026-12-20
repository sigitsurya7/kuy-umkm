import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { warehouseInputSchema } from "@/server/modules/inventory/schemas";
import { createWarehouse, listWarehouses } from "@/server/modules/inventory/warehouse.service";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/warehouses">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const activeOnly = req.nextUrl.searchParams.get("active") === "1";
    return ok({ warehouses: await listWarehouses(ctx, { activeOnly }) });
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, warehouseInputSchema);
    return ok({ warehouse: await createWarehouse(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
