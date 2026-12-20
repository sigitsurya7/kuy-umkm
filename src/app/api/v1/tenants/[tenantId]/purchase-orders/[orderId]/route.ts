import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { getPurchaseOrder, updatePurchaseOrder } from "@/server/modules/inventory/purchase-order.service";
import { purchaseOrderInputSchema } from "@/server/modules/inventory/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/purchase-orders/[orderId]">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    return ok({ purchaseOrder: await getPurchaseOrder(ctx, routeId(orderId, "Pesanan pembelian")) });
  });
}

/** Replaces a DRAFT purchase order. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const id = routeId(orderId, "Pesanan pembelian");
    const input = await parseJson(req, purchaseOrderInputSchema);
    await updatePurchaseOrder(ctx, id, input, requestMeta(req));
    return ok({ purchaseOrder: await getPurchaseOrder(ctx, id) });
  });
}
