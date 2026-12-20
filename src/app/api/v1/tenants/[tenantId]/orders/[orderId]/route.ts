import type { NextRequest } from "next/server";
import { handle, ok, requireApiTenant, routeId } from "@/server/http/api";
import { getOrder } from "@/server/modules/commerce/order.service";

export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/orders/[orderId]">) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    return ok({ order: await getOrder(ctx, routeId(orderId, "Pesanan")) });
  });
}
