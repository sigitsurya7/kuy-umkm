import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { commerceSettingsSchema } from "@/server/modules/commerce/schemas";
import { getCommerceSettings, updateCommerceSettings } from "@/server/modules/commerce/settings.service";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/commerce-settings">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await getCommerceSettings(ctx));
  });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    await updateCommerceSettings(ctx, await parseJson(req, commerceSettingsSchema), requestMeta(req));
    return ok(await getCommerceSettings(ctx));
  });
}
