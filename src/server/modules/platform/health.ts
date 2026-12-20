import "server-only";
import { systemDb } from "@/server/db/clients";
import { log } from "@/server/log";
import { storage } from "@/server/modules/media/storage";
import { listJobStatus } from "./jobs";

/** A job is stale when it has not finished for this long (worker default interval: 60 s). */
const JOB_STALE_MS = 10 * 60 * 1000;
/** The retention job runs hourly. */
const SLOW_JOBS: Record<string, number> = { "retention.auth": 2 * 60 * 60 * 1000 };
const EXPECTED_JOBS = ["orders.expire", "reservations.expire", "domains.recheck", "retention.auth"];

type Check = { ok: boolean; ms: number };

async function timed(name: string, fn: () => Promise<unknown>): Promise<Check> {
  const started = Date.now();
  try {
    await fn();
    return { ok: true, ms: Date.now() - started };
  } catch (error) {
    // Details go to the log, not to the unauthenticated response.
    log.error("readiness_check_failed", { check: name, error });
    return { ok: false, ms: Date.now() - started };
  }
}

export type Readiness = {
  status: "ok" | "degraded";
  checks: { database: Check; storage: Check };
  jobs: { name: string; lastFinishedAt: string | null; stale: boolean; failing: boolean }[];
};

export async function checkReadiness(now = new Date()): Promise<Readiness> {
  const database = await timed("database", () => systemDb().$queryRaw`SELECT 1`);
  const store = await timed("storage", () => storage().check());
  let jobs: Readiness["jobs"] = [];
  if (database.ok) {
    const rows = await listJobStatus();
    jobs = EXPECTED_JOBS.map((name) => {
      const row = rows.find((r) => r.name === name);
      const limit = SLOW_JOBS[name] ?? JOB_STALE_MS;
      return {
        name,
        lastFinishedAt: row?.lastFinishedAt?.toISOString() ?? null,
        stale: !row?.lastFinishedAt || now.getTime() - row.lastFinishedAt.getTime() > limit,
        failing: !!row?.lastError,
      };
    });
  }
  return { status: database.ok && store.ok ? "ok" : "degraded", checks: { database, storage: store }, jobs };
}
