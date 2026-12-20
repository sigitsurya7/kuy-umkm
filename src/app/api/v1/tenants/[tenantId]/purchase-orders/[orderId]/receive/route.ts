import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { receivePurchaseOrder } from "@/server/modules/inventory/purchase-order.service";
import { receiveSchema } from "@/server/modules/inventory/schemas";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/purchase-orders/[orderId]/receive">) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const input = await parseJson(req, receiveSchema);
    return ok({ result: await receivePurchaseOrder(ctx, routeId(orderId, "Pesanan pembelian"), input, requestMeta(req)) });
  });
}
