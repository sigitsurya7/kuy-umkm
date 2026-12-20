import type { NextRequest } from "next/server";
import { ok, parseJson } from "@/server/http/api";
import { handleStorefront } from "@/server/http/storefront-api";
import { quoteCart } from "@/server/modules/commerce/checkout.service";
import { cartSchema } from "@/server/modules/commerce/schemas";

/** Re-prices the buyer's cart from the database (prices, availability, shipping options). */
export async function POST(req: NextRequest, { params }: RouteContext<"/site/[tenantId]/api/toko/keranjang">) {
  const { tenantId } = await params;
  return handleStorefront(req, { tenantId, rateLimit: { name: "quote", limit: 120, windowSeconds: 60 } }, async () =>
    ok(await quoteCart(tenantId, await parseJson(req, cartSchema))),
  );
}
