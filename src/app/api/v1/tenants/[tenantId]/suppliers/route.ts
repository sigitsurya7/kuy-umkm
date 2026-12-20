import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { supplierInputSchema } from "@/server/modules/inventory/schemas";
import { createSupplier, listSuppliers } from "@/server/modules/inventory/supplier.service";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/suppliers">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const activeOnly = req.nextUrl.searchParams.get("active") === "1";
    return ok({ suppliers: await listSuppliers(ctx, { activeOnly }) });
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, supplierInputSchema);
    return ok({ supplier: await createSupplier(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
