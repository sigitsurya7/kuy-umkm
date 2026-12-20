import type { NextRequest } from "next/server";
import { z } from "zod";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { setPurchaseOrderStatus } from "@/server/modules/inventory/purchase-order.service";

const bodySchema = z.object({ status: z.enum(["ORDERED", "CANCELLED"]) });

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/purchase-orders/[orderId]/status">) {
  return handle(req, async () => {
    const { tenantId, orderId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const { status } = await parseJson(req, bodySchema);
    await setPurchaseOrderStatus(ctx, routeId(orderId, "Pesanan pembelian"), status, requestMeta(req));
    return ok({ status });
  });
}
