import "server-only";
import { revalidateTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { NextRequest } from "next/server";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import { clientIp, errorResponse } from "./api";
import { enforceRateLimit } from "./rate-limit";

/**
 * Wrapper for the public storefront API (/api/toko/* on a tenant host,
 * rewritten by the proxy to /site/<tenantId>/api/toko/*). The tenant id comes
 * from that rewrite — the proxy only rewrites ACTIVE domains — never from the
 * request body.
 *
 * Buyers are anonymous, so there is no session cookie to protect, but
 * state-changing calls still must come from the storefront's own pages:
 * the Origin host has to equal the request host.
 */
export async function handleStorefront(
  req: NextRequest,
  options: { tenantId: string; rateLimit?: { name: string; limit: number; windowSeconds: number }; invalidate?: boolean },
  fn: () => Promise<Response>,
): Promise<Response> {
  try {
    assertStorefrontOrigin(req);
    if (options.rateLimit) {
      const { name, limit, windowSeconds } = options.rateLimit;
      await enforceRateLimit(`store:${name}:${options.tenantId}:${clientIp(req) ?? "unknown"}`, limit, windowSeconds);
    }
    const res = await fn();
    // New orders change stock, which product pages show.
    if (options.invalidate && res.status < 400) revalidateTag(`site:${options.tenantId}`, { expire: 0 });
    return res;
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof AppError) return errorResponse(error);
    log.error("unhandled_storefront_api_error", { path: req.nextUrl.pathname, tenantId: options.tenantId, error });
    return errorResponse(new AppError("INTERNAL", "Terjadi kesalahan pada server. Silakan coba lagi."));
  }
}

function assertStorefrontOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    originHost = null;
  }
  if (!host || originHost !== host.toLowerCase()) throw new AppError("CSRF_REJECTED", "Permintaan ditolak (asal tidak valid).");
}
