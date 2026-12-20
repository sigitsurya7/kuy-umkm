import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { cancelCount } from "@/server/modules/inventory/count.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/inventory/counts/[countId]/cancel">) {
  return handle(req, async () => {
    const { tenantId, countId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await cancelCount(ctx, routeId(countId, "Stok opname"), requestMeta(req));
    return ok({ cancelled: true });
  });
}
