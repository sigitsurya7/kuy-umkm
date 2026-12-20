import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { getBusinessProfile, updateBusinessProfile } from "@/server/modules/business/profile.service";
import { updateProfileSchema } from "@/server/modules/business/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/business-profile">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ profile: await getBusinessProfile(ctx) });
  });
}

/** Full replacement of the editable profile (omitted optional fields are cleared). */
export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, updateProfileSchema);
    await updateBusinessProfile(ctx, input, requestMeta(req));
    return ok({ profile: await getBusinessProfile(ctx) });
  });
}
