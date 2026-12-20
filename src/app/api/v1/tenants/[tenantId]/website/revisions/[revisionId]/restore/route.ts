import type { NextRequest } from "next/server";
import { handle, ok, requestMeta, requireApiTenant, routeId } from "@/server/http/api";
import { getWebsite, restoreRevisionToDraft } from "@/server/modules/website/website.service";

/** Copies a revision into the draft. Nothing goes live until the next publish. */
export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/website/revisions/[revisionId]/restore">) {
  return handle(req, async () => {
    const { tenantId, revisionId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await restoreRevisionToDraft(ctx, routeId(revisionId, "Revisi"), requestMeta(req));
    return ok({ website: await getWebsite(ctx) });
  });
}
