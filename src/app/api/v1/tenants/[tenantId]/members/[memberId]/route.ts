import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { removeMember, updateMember } from "@/server/modules/tenancy/member.service";
import { updateMemberSchema } from "@/server/modules/tenancy/schemas";

type Ctx = RouteContext<"/api/v1/tenants/[tenantId]/members/[memberId]">;

export async function PATCH(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, memberId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const input = await parseJson(req, updateMemberSchema);
    return ok({ member: await updateMember(ctx, memberId, input, requestMeta(req)) });
  });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  return handle(req, async () => {
    const { tenantId, memberId } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    await removeMember(ctx, memberId, requestMeta(req));
    return ok({ removed: true });
  });
}
