import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { clearOrderAttention, getOrder } from "@/server/modules/commerce/order.service";
import { clearAttentionSchema } from "@/server/modules/commerce/schemas";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/orders/[orderId]/clear-attention">) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const id = routeId(orderId, "Pesanan");
    const { note } = await parseJson(req, clearAttentionSchema);
    await clearOrderAttention(ctx, id, note, requestMeta(req));
    return ok({ order: await getOrder(ctx, id) });
  });
}
