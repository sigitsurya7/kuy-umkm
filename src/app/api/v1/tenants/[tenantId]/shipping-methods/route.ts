import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { shippingMethodSchema } from "@/server/modules/commerce/schemas";
import { createShippingMethod, listShippingMethods } from "@/server/modules/commerce/settings.service";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/shipping-methods">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ shippingMethods: await listShippingMethods(ctx) });
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, shippingMethodSchema);
    return ok({ shippingMethod: await createShippingMethod(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
