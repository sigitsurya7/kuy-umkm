import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { deleteCategory, updateCategory } from "@/server/modules/catalog/category.service";
import { categoryInputSchema } from "@/server/modules/catalog/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/categories/[categoryId]">;

export async function PATCH(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, categoryId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const input = await parseJson(req, categoryInputSchema);
    return ok({ category: await updateCategory(ctx, routeId(categoryId, "Kategori"), input, requestMeta(req)) });
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, categoryId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await deleteCategory(ctx, routeId(categoryId, "Kategori"), requestMeta(req));
    return ok({ deleted: true });
  });
}
