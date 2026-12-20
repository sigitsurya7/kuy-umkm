import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiAdmin, routeId } from "@/server/http/api";
import { userStatusSchema } from "@/server/modules/platform/schemas";
import { setUserStatus } from "@/server/modules/platform/users.service";

export async function PUT(req: NextRequest, { params }: RouteContext<"/api/v1/admin/users/[userId]/status">) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    const id = routeId((await params).userId, "Pengguna");
    const input = await parseJson(req, userStatusSchema);
    await setUserStatus(admin, id, input.status, input.reason, requestMeta(req));
    return ok({ status: input.status });
  });
}
