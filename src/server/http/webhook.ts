import "server-only";
import { revalidateTag } from "next/cache";
import type { NextRequest } from "next/server";
import type { PaymentProvider } from "@/generated/prisma/client";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import { handlePaymentNotification } from "@/server/modules/commerce/webhook.service";
import { errorResponse, ok } from "./api";

const MAX_BODY_BYTES = 64 * 1024;

/**
 * Payment provider notifications. Not wrapped in handle(): they come from the
 * provider's servers, not a browser, so the same-origin CSRF check does not
 * apply — authenticity comes from the signature / callback token verified
 * with the tenant's own credential.
 *
 * Status codes: 200 for anything handled (including duplicates and events we
 * deliberately ignore, so the provider stops retrying); 401 for a bad
 * signature; 404 for an unknown tenant or missing credential; 5xx only for
 * real failures, which the provider retries.
 */
export async function receivePaymentWebhook(req: NextRequest, provider: PaymentProvider, tenantId: string): Promise<Response> {
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) throw new AppError("VALIDATION_FAILED", "Payload terlalu besar.");
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new AppError("VALIDATION_FAILED", "Format notifikasi tidak valid.");
    }
    const outcome = await handlePaymentNotification(provider, tenantId, body, req.headers);
    if (outcome === "processed" || outcome === "amount_mismatch") revalidateTag(`site:${tenantId}`, { expire: 0 });
    log.info("webhook_received", { provider, tenantId, outcome });
    return ok({ outcome });
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error);
    log.error("webhook_failed", { provider, tenantId, error });
    return errorResponse(new AppError("INTERNAL", "Gagal memproses notifikasi."));
  }
}
