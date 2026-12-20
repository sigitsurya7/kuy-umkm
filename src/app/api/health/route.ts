import { connection } from "next/server";

/**
 * Liveness: the Node process answers. No dependencies are checked, so a
 * database outage does not make PM2/uptime monitors restart healthy processes.
 */
export async function GET() {
  await connection();
  return Response.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
}
