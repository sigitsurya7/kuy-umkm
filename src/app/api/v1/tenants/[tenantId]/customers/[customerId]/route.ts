import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { deleteCustomer, getCustomer, updateCustomer } from "@/server/modules/customers/customer.service";
import { customerInputSchema } from "@/server/modules/customers/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/customers/[customerId]">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, customerId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    return ok({ customer: await getCustomer(ctx, routeId(customerId, "Pelanggan")) });
  });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, customerId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const id = routeId(customerId, "Pelanggan");
    const input = await parseJson(req, customerInputSchema);
    await updateCustomer(ctx, id, input, requestMeta(req));
    return ok({ customer: await getCustomer(ctx, id) });
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, customerId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await deleteCustomer(ctx, routeId(customerId, "Pelanggan"), requestMeta(req));
    return ok({ deleted: true });
  });
}
