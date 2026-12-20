import type { NextRequest } from "next/server";
import { z } from "zod";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { addCustomDomain, dnsTargets, listDomains } from "@/server/modules/domains/domain.service";

const addSchema = z.object({ hostname: z.string().trim().min(1, "Isi nama domain.").max(260) });

export async function GET(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/domains">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    return ok({ domains: await listDomains(ctx), targets: dnsTargets() });
  });
}

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/domains">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    const { hostname } = await parseJson(req, addSchema);
    return ok({ domain: await addCustomDomain(ctx, hostname, requestMeta(req)) }, { status: 201 });
  });
}
