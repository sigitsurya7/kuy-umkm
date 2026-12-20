import type { NextRequest } from "next/server";
import { handle, ok, parseQuery, requireApiTenant } from "@/server/http/api";
import { stockListQuery } from "@/server/modules/inventory/schemas";
import { listStock } from "@/server/modules/inventory/stock.service";

export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/inventory/stock">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await listStock(ctx, parseQuery(req, stockListQuery)));
  });
}
