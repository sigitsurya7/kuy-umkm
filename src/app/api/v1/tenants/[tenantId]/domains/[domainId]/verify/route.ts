import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { verifyDomain } from "@/server/modules/domains/domain.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/domains/[domainId]/verify">) {
  return handle(req, async () => {
    const { tenantId, domainId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    // Each check sends DNS queries; keep it to a human pace.
    await enforceRateLimit(`domain-verify:${ctx.tenantId}`, 20, 600);
    return ok(await verifyDomain(ctx, routeId(domainId, "Domain"), requestMeta(req)));
  });
}
