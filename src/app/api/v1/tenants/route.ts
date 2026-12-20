import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiUser } from "@/server/http/api";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { listMembershipsForUser } from "@/server/modules/tenancy/tenant-context";
import { createTenantSchema } from "@/server/modules/tenancy/schemas";
import { createTenant } from "@/server/modules/tenancy/tenant.service";

/** Businesses the current user belongs to. */
export async function GET(req: NextRequest) {
  return handle(req, async () => {
    const { user } = await requireApiUser(req);
    return ok({ tenants: await listMembershipsForUser(user.id) });
  });
}

export async function POST(req: NextRequest) {
  return handle(req, async () => {
    const { user } = await requireApiUser(req);
    await enforceRateLimit(`tenant-create:user:${user.id}`, 5, 3600);
    const input = await parseJson(req, createTenantSchema);
    const tenant = await createTenant(user.id, input, requestMeta(req));
    return ok({ tenant }, { status: 201 });
  });
}
