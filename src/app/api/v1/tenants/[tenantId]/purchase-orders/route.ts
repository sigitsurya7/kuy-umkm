import type { NextRequest } from "next/server";
import { z } from "zod";
import { handle, ok, parseJson, parseQuery, requestMeta, requireApiTenant } from "@/server/http/api";
import { createPurchaseOrder, listPurchaseOrders } from "@/server/modules/inventory/purchase-order.service";
import { purchaseOrderInputSchema } from "@/server/modules/inventory/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/purchase-orders">;

const listQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  status: z.enum(["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]).optional().catch(undefined),
});

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await listPurchaseOrders(ctx, parseQuery(req, listQuery)));
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, purchaseOrderInputSchema);
    return ok({ purchaseOrder: await createPurchaseOrder(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
