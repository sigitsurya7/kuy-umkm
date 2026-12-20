import { connection } from "next/server";
import { checkReadiness } from "@/server/modules/platform/health";

/**
 * Readiness: 200 when the database and object storage answer, 503 otherwise.
 * Background-job freshness is reported (`jobs`) but does not fail readiness:
 * a stalled worker must alert, not take the web servers out of rotation.
 * The body names components and timings only — never error details.
 */
export async function GET() {
  await connection();
  const report = await checkReadiness();
  return Response.json(report, { status: report.status === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } });
}
