import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiAdmin, routeId } from "@/server/http/api";
import { changePlanSchema } from "@/server/modules/platform/schemas";
import { changeTenantPlan } from "@/server/modules/platform/tenants.service";

export async function PUT(req: NextRequest, { params }: RouteContext<"/api/v1/admin/tenants/[tenantId]/plan">) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    const id = routeId((await params).tenantId, "Bisnis");
    const { planId } = await parseJson(req, changePlanSchema);
    await changeTenantPlan(admin, id, planId, requestMeta(req));
    // Checkout availability (online payments) is cached per tenant.
    revalidateTag(`site:${id}`, { expire: 0 });
    return ok({ planId });
  });
}
