import type { NextRequest } from "next/server";
import { handle, ok, parseJson, parseQuery, requestMeta, requireApiTenant } from "@/server/http/api";
import { createCustomer, listCustomers } from "@/server/modules/customers/customer.service";
import { customerInputSchema } from "@/server/modules/customers/schemas";
import { pageQuery } from "@/server/modules/shared/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/customers">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await listCustomers(ctx, parseQuery(req, pageQuery)));
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, customerInputSchema);
    return ok({ customer: await createCustomer(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
