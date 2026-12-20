import type { NextRequest } from "next/server";
import { z } from "zod";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { getWebsite, saveWebsiteDraft } from "@/server/modules/website/website.service";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/website">;

/** Content is validated against the chosen template release by the service. */
const draftSchema = z.object({
  templateKey: z.string().min(1).max(40),
  templateVersion: z.string().min(1).max(20),
  content: z.unknown(),
});

export async function GET(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ website: await getWebsite(ctx) });
  });
}

/** Replaces the draft (template choice + full content). Publishing is separate. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, draftSchema);
    await saveWebsiteDraft(ctx, input, requestMeta(req));
    return ok({ website: await getWebsite(ctx) });
  });
}
