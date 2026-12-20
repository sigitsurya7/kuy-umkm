import type { NextRequest } from "next/server";
import { handle, ok, parseJson, parseQuery, requestMeta, requireApiTenant } from "@/server/http/api";
import { listCounts, startCount } from "@/server/modules/inventory/count.service";
import { startCountSchema } from "@/server/modules/inventory/schemas";
import { pageQuery } from "@/server/modules/shared/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/inventory/counts">;

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok(await listCounts(ctx, parseQuery(req, pageQuery).page));
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, startCountSchema);
    return ok({ count: await startCount(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
