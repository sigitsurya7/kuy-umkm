import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { getOrder, shipOrder } from "@/server/modules/commerce/order.service";
import { shipOrderSchema } from "@/server/modules/commerce/schemas";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/orders/[orderId]/ship">) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const id = routeId(orderId, "Pesanan");
    await shipOrder(ctx, id, await parseJson(req, shipOrderSchema), requestMeta(req));
    return ok({ order: await getOrder(ctx, id) });
  });
}
