import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiAdmin } from "@/server/http/api";
import { createPlan, listPlans } from "@/server/modules/platform/plans.service";
import { createPlanSchema } from "@/server/modules/platform/schemas";

export async function GET(req: NextRequest) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    return ok({ plans: await listPlans(admin) });
  });
}

export async function POST(req: NextRequest) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    const plan = await createPlan(admin, await parseJson(req, createPlanSchema), requestMeta(req));
    return ok(plan, { status: 201 });
  });
}
