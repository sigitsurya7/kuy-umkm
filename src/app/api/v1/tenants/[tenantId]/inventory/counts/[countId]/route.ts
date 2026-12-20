import type { NextRequest } from "next/server";
import { handle, ok, requireApiTenant, routeId } from "@/server/http/api";
import { getCount } from "@/server/modules/inventory/count.service";

export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/inventory/counts/[countId]">) {
  return handle(req, async () => {
    const { tenantId, countId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    return ok({ count: await getCount(ctx, routeId(countId, "Stok opname")) });
  });
}
