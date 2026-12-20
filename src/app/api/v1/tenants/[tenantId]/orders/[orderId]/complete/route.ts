import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { completeOrder, getOrder } from "@/server/modules/commerce/order.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/orders/[orderId]/complete">) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const id = routeId(orderId, "Pesanan");
    await completeOrder(ctx, id, requestMeta(req));
    return ok({ order: await getOrder(ctx, id) });
  });
}
