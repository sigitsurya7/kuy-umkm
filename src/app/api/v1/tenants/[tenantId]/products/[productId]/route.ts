import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { deleteProduct, getProduct, updateProduct } from "@/server/modules/catalog/product.service";
import { productInputSchema } from "@/server/modules/catalog/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/products/[productId]">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, productId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    return ok({ product: await getProduct(ctx, routeId(productId, "Produk")) });
  });
}

/** Full replacement of the product's editable state (variants, attributes, images included). */
export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, productId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const id = routeId(productId, "Produk");
    const input = await parseJson(req, productInputSchema);
    await updateProduct(ctx, id, input, requestMeta(req));
    return ok({ product: await getProduct(ctx, id) });
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, productId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await deleteProduct(ctx, routeId(productId, "Produk"), requestMeta(req));
    return ok({ deleted: true });
  });
}
