import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { handle, ok, requestMeta, requireApiTenant } from "@/server/http/api";
import { deletePaymentCredential, getCommerceSettings } from "@/server/modules/commerce/settings.service";

const providerSchema = z.enum(["MIDTRANS", "XENDIT"]);

export async function DELETE(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/payment-credentials/[provider]">) {
  return handle(req, async () => {
    const { tenantId, provider } = await params;
    const { ctx } = await requireApiTenant(req, tenantId);
    const parsed = providerSchema.safeParse(provider.toUpperCase());
    if (!parsed.success) throw new AppError("NOT_FOUND", "Penyedia pembayaran tidak ditemukan.");
    await deletePaymentCredential(ctx, parsed.data, requestMeta(req));
    return ok(await getCommerceSettings(ctx));
  });
}
