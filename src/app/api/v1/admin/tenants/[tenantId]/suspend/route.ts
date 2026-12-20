import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiAdmin, routeId } from "@/server/http/api";
import { suspendTenantSchema } from "@/server/modules/platform/schemas";
import { suspendTenant } from "@/server/modules/platform/tenants.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/admin/tenants/[tenantId]/suspend">) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    const id = routeId((await params).tenantId, "Bisnis");
    const { reason } = await parseJson(req, suspendTenantSchema);
    await suspendTenant(admin, id, reason, requestMeta(req));
    // Cached storefront pages of this tenant must not outlive the suspension.
    revalidateTag(`site:${id}`, { expire: 0 });
    return ok({ suspended: true });
  });
}
