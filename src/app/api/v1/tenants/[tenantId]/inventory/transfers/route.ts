import type { NextRequest } from "next/server";
import { handle, ok, parseJson, parseQuery, requestMeta, requireApiTenant } from "@/server/http/api";
import { transferSchema } from "@/server/modules/inventory/schemas";
import { createTransfer, listTransfers } from "@/server/modules/inventory/stock.service";
import { pageQuery } from "@/server/modules/shared/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/inventory/transfers">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await listTransfers(ctx, parseQuery(req, pageQuery).page));
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, transferSchema);
    return ok({ transfer: await createTransfer(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
