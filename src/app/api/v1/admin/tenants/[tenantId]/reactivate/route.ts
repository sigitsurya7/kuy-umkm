import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiAdmin, routeId } from "@/server/http/api";
import { reactivateTenant } from "@/server/modules/platform/tenants.service";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/admin/tenants/[tenantId]/reactivate">) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    const id = routeId((await params).tenantId, "Bisnis");
    await reactivateTenant(admin, id, requestMeta(req));
    revalidateTag(`site:${id}`, { expire: 0 });
    return ok({ suspended: false });
  });
}
