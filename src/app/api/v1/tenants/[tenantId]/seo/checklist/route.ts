import type { NextRequest } from "next/server";
import { handle, ok, requireApiTenant } from "@/server/http/api";
import { getSeoChecklist } from "@/server/modules/seo/checklist.service";

export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/seo/checklist">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ checklist: await getSeoChecklist(ctx) });
  });
}
