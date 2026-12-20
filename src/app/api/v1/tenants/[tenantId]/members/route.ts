import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { addMember, listMembers } from "@/server/modules/tenancy/member.service";
import { addMemberSchema } from "@/server/modules/tenancy/schemas";

export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/members">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ members: await listMembers(ctx) });
  });
}

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/members">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const input = await parseJson(req, addMemberSchema);
    return ok({ member: await addMember(ctx, input, requestMeta(req)) }, { status: 201 });
  });
}
