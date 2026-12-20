import type { NextRequest } from "next/server";
import { handle, ok, parseJson, requestMeta, requireApiTenant } from "@/server/http/api";
import { paymentCredentialSchema } from "@/server/modules/commerce/schemas";
import { getCommerceSettings, savePaymentCredential } from "@/server/modules/commerce/settings.service";

/** Stores (encrypted) or replaces a provider credential. Secrets are never returned. */
export async function PUT(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/payment-credentials">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    await savePaymentCredential(ctx, await parseJson(req, paymentCredentialSchema), requestMeta(req));
    return ok(await getCommerceSettings(ctx));
  });
}
