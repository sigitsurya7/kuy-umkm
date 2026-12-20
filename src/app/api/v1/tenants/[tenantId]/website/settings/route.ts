import type { NextRequest } from "next/server";
import { z } from "zod";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { updateWebsiteSettings } from "@/server/modules/website/website.service";

const settingsSchema = z.object({ llmsTxtEnabled: z.boolean() });

export async function PUT(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/website/settings">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, settingsSchema);
    await updateWebsiteSettings(ctx, input, requestMeta(req));
    return ok({ settings: input });
  });
}
