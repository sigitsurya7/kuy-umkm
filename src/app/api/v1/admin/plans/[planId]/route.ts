import { revalidateTag } from "next/cache";
import { ALL_SITES_TAG } from "@/app/site/cached";
import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiAdmin, routeId } from "@/server/http/api";
import { updatePlan } from "@/server/modules/platform/plans.service";
import { updatePlanSchema } from "@/server/modules/platform/schemas";

export async function PUT(req: NextRequest, { params }: RouteContext<"/api/v1/admin/plans/[planId]">) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    const id = routeId((await params).planId, "Paket");
    await updatePlan(admin, id, await parseJson(req, updatePlanSchema), requestMeta(req));
    // Entitlements feed cached checkout availability on every storefront of the plan.
    revalidateTag(ALL_SITES_TAG, { expire: 0 });
    return ok({ id });
  });
}
