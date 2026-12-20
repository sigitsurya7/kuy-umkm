import type { NextRequest } from "next/server";
import { ok } from "@/server/http/api";
import { handleStorefront } from "@/server/http/storefront-api";
import { retryPayment } from "@/server/modules/commerce/checkout.service";

/** Starts a new payment attempt for a pending online order (previous one failed or expired). */
export async function POST(req: NextRequest, { params }: RouteContext<"/site/[tenantId]/api/toko/pesanan/[token]/bayar">) {
  const { tenantId, token } = await params;
  return handleStorefront(req, { tenantId, rateLimit: { name: "pay", limit: 10, windowSeconds: 600 } }, async () =>
    ok({ paymentUrl: await retryPayment(tenantId, token) }),
  );
}
