import { connection, type NextRequest } from "next/server";
import { isCertificateAllowed } from "@/server/modules/domains/domain.service";

/**
 * Certificate gate for the TLS layer: 200 when `?domain=` is the app host or
 * an ACTIVE domain of an ACTIVE tenant, 404 otherwise. Called by
 * scripts/domain-certs.ts before requesting a certificate, and usable as the
 * "ask" endpoint of a reverse proxy with on-demand TLS. It reveals only
 * whether a hostname is live on the platform, which DNS already shows.
 */
export async function GET(req: NextRequest) {
  await connection();
  const domain = req.nextUrl.searchParams.get("domain") ?? "";
  const allowed = domain.length <= 253 && (await isCertificateAllowed(domain));
  return new Response(allowed ? "ok" : "not found", { status: allowed ? 200 : 404, headers: { "cache-control": "no-store" } });
}
