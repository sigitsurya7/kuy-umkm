import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handle, ok, parseJson, requestMeta, requireApiAdmin, routeId } from "@/server/http/api";
import { purgeTenant } from "@/server/modules/platform/purge.service";

const purgeSchema = z.object({ confirmSlug: z.string().trim().min(1, "Ketik alamat bisnis.").max(60) });

/** Permanent deletion (tenant must be suspended first). */
export async function DELETE(req: NextRequest, { params }: RouteContext<"/api/v1/admin/tenants/[tenantId]">) {
  return handle(req, async () => {
    const { admin } = await requireApiAdmin(req);
    const id = routeId((await params).tenantId, "Bisnis");
    const { confirmSlug } = await parseJson(req, purgeSchema);
    const result = await purgeTenant(admin, id, confirmSlug, requestMeta(req));
    revalidateTag(`site:${id}`, { expire: 0 });
    return ok(result);
  });
}
