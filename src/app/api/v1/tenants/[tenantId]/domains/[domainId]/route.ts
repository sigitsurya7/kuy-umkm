import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { removeDomain } from "@/server/modules/domains/domain.service";

export async function DELETE(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/domains/[domainId]">) {
  return handle(req, async () => {
    const { tenantId, domainId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await removeDomain(ctx, routeId(domainId, "Domain"), requestMeta(req));
    return ok({ removed: true });
  });
}
