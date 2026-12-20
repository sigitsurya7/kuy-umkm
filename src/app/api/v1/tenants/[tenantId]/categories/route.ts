import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { createCategory, listCategories } from "@/server/modules/catalog/category.service";
import { categoryInputSchema } from "@/server/modules/catalog/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/categories">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ categories: await listCategories(ctx) });
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, categoryInputSchema);
    return ok({ category: await createCategory(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
