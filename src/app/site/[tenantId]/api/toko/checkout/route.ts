import type { NextRequest } from "next/server";
import { ok, parseJson } from "@/server/http/api";
import { handleStorefront } from "@/server/http/storefront-api";
import { placeOrder } from "@/server/modules/commerce/checkout.service";
import { checkoutSchema } from "@/server/modules/commerce/schemas";

export async function POST(req: NextRequest, { params }: RouteContext<"/site/[tenantId]/api/toko/checkout">) {
  const { tenantId } = await params;
  return handleStorefront(req, { tenantId, rateLimit: { name: "checkout", limit: 10, windowSeconds: 600 }, invalidate: true }, async () =>
    ok({ order: await placeOrder(tenantId, await parseJson(req, checkoutSchema)) }, { status: 201 }),
  );
}
