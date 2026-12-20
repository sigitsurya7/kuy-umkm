import type { NextRequest } from "next/server";
import { handle, ok, requireApiTenant } from "@/server/http/api";
import { listTrackedVariants } from "@/server/modules/inventory/stock.service";

/** Stock-tracked variants for item pickers. */
export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/inventory/variants">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ variants: await listTrackedVariants(ctx) });
  });
}
