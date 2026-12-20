import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requireApiTenant, routeId } from "@/server/http/api";
import { saveCountLines } from "@/server/modules/inventory/count.service";
import { countLinesSchema } from "@/server/modules/inventory/schemas";

/** Saves entered physical quantities (draft counts only). */
export async function PUT(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/inventory/counts/[countId]/lines">) {
  return handle(req, async () => {
    const { tenantId, countId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const input = await parseJson(req, countLinesSchema);
    await saveCountLines(ctx, routeId(countId, "Stok opname"), input);
    return ok({ saved: true });
  });
}
