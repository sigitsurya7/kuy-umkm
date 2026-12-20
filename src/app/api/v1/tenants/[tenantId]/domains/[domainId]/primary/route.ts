import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { setPrimaryDomain } from "@/server/modules/domains/domain.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/domains/[domainId]/primary">) {
  return handle(req, async () => {
    const { tenantId, domainId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await setPrimaryDomain(ctx, routeId(domainId, "Domain"), requestMeta(req));
    return ok({ primary: true });
  });
}
