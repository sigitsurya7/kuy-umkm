import type { NextRequest } from "next/server";
import { handle, ok, parseQuery, requireApiTenant } from "@/server/http/api";
import { listOrders } from "@/server/modules/commerce/order.service";
import { orderListQuery } from "@/server/modules/commerce/schemas";

export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/orders">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await listOrders(ctx, parseQuery(req, orderListQuery)));
  });
}
