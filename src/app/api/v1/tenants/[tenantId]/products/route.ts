import type { NextRequest } from "next/server";
import { handle, ok, parseJson, parseQuery, requestMeta, requireApiTenant } from "@/server/http/api";
import { createProduct, listProducts } from "@/server/modules/catalog/product.service";
import { productInputSchema, productListQuery } from "@/server/modules/catalog/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/products">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await listProducts(ctx, parseQuery(req, productListQuery)));
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, productInputSchema);
    return ok({ product: await createProduct(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
