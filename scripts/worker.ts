/**
 * Background worker. Each pass runs:
 *   orders.expire        unpaid / unconfirmed orders past their deadline
 *   reservations.expire  lapsed stock reservations
 *   domains.recheck      pending custom-domain claims (DNS TXT), at most every 10 min per domain
 *   retention.auth       dead sessions and old rate-limit windows, hourly
 * and records each run in worker_heartbeats (shown by /api/health/ready).
 * Run as its own process next to the web server:
 *
 *   npm run worker            — loop every WORKER_INTERVAL_SECONDS (default 60)
 *   npm run worker -- --once  — run one pass and exit (cron-style)
 *
 * The jobs are idempotent and use SKIP LOCKED, so running more than one
 * worker (or overlapping passes) is safe.
 *
 * Storefront pages are cached for minutes ('use cache' + cacheLife), and this
 * process cannot reach the Next.js cache; availability shown on product pages
 * can therefore lag an expiry by up to that lifetime. Checkout always
 * re-checks stock on the server, so stale display never causes overselling.
 */
import "dotenv/config";
import { disconnectDb } from "@/server/db/clients";
import { expireDueOrders } from "@/server/modules/commerce/expiry";
import { recheckPendingDomains } from "@/server/modules/domains/domain.service";
import { expireDueReservations } from "@/server/modules/inventory/reservation-expiry";
import { lastFinished, purgeExpiredAuthData, runJob } from "@/server/modules/platform/jobs";

const intervalMs = Math.max(10, Number(process.env.WORKER_INTERVAL_SECONDS ?? 60)) * 1000;
const once = process.argv.includes("--once");
let stopping = false;
let wake: (() => void) | null = null;

const HOUR_MS = 60 * 60 * 1000;

/** One failing job must not stop the others; its error is logged and kept in worker_heartbeats. */
async function safely<T>(name: string, job: () => Promise<T>): Promise<T | null> {
  try {
    return await job();
  } catch (error) {
    console.error(JSON.stringify({ level: "error", msg: "worker.job_failed", job: name, error: error instanceof Error ? error.message : String(error) }));
    return null;
  }
}

async function pass() {
  const started = Date.now();
  const orders = await safely("orders.expire", () => runJob("orders.expire", async () => ({ expired: (await expireDueOrders()).expired })));
  const reservations = await safely("reservations.expire", () => runJob("reservations.expire", async () => ({ expired: await expireDueReservations() })));
  const domains = await safely("domains.recheck", () => runJob("domains.recheck", () => recheckPendingDomains()));
  const retentionLast = (await lastFinished("retention.auth"))?.getTime() ?? 0;
  const retention = Date.now() - retentionLast >= HOUR_MS ? await safely("retention.auth", () => runJob("retention.auth", () => purgeExpiredAuthData())) : null;

  if (orders?.expired || reservations?.expired || domains?.activated || domains?.failed || retention?.sessions) {
    console.log(JSON.stringify({ level: "info", msg: "worker.pass", orders, reservations, domains, retention, ms: Date.now() - started }));
  }
}

async function main() {
  console.log(JSON.stringify({ level: "info", msg: "worker.start", intervalMs, once }));
  do {
    try {
      await pass();
    } catch (error) {
      console.error(JSON.stringify({ level: "error", msg: "worker.pass_failed", error: error instanceof Error ? error.message : String(error) }));
    }
    if (once || stopping) break;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, intervalMs);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    wake = null;
  } while (!stopping);
  await disconnectDb();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
    wake?.();
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
