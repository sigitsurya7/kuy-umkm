import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiTenant } from "@/server/http/api";
import { publishWebsite } from "@/server/modules/website/website.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/website/publish">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ revision: await publishWebsite(ctx, requestMeta(req)) }, { status: 201 });
  });
}
