import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { adjustmentSchema } from "@/server/modules/inventory/schemas";
import { adjustStock } from "@/server/modules/inventory/stock.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/inventory/adjustments">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, adjustmentSchema);
    return ok({ adjustment: await adjustStock(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
