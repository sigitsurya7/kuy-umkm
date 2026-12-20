import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { shippingMethodSchema } from "@/server/modules/commerce/schemas";
import { deleteShippingMethod, updateShippingMethod } from "@/server/modules/commerce/settings.service";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/shipping-methods/[methodId]">;

export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, methodId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const input = await parseJson(req, shippingMethodSchema);
    await updateShippingMethod(ctx, routeId(methodId, "Metode pengiriman"), input, requestMeta(req));
    return ok({ updated: true });
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, methodId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await deleteShippingMethod(ctx, routeId(methodId, "Metode pengiriman"), requestMeta(req));
    return ok({ deleted: true });
  });
}
