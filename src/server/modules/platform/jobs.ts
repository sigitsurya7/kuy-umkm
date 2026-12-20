import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";

/**
 * Background-job bookkeeping and platform-level retention. Platform tables
 * (sessions, rate-limit buckets, heartbeats) have no tenant, so this module
 * uses the system connection.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Dead sessions (expired or revoked) are kept this long for support questions, then deleted with their refresh tokens. */
export const SESSION_RETENTION_DAYS = 30;

/**
 * Runs one job and records start, finish, result and error in
 * worker_heartbeats. The readiness endpoint reports jobs that have not
 * finished recently, so a dead worker becomes visible.
 */
export async function runJob<T extends Prisma.InputJsonObject>(name: string, job: () => Promise<T>, now = new Date()): Promise<T> {
  const db = systemDb();
  await db.workerHeartbeat.upsert({ where: { name }, create: { name, lastStartedAt: now }, update: { lastStartedAt: now } });
  try {
    const result = await job();
    await db.workerHeartbeat.update({ where: { name }, data: { lastFinishedAt: new Date(), lastError: null, lastResult: result } });
    return result;
  } catch (error) {
    await db.workerHeartbeat.update({ where: { name }, data: { lastError: error instanceof Error ? error.message.slice(0, 1000) : String(error) } });
    throw error;
  }
}

export async function lastFinished(name: string): Promise<Date | null> {
  const row = await systemDb().workerHeartbeat.findUnique({ where: { name }, select: { lastFinishedAt: true } });
  return row?.lastFinishedAt ?? null;
}

export type JobStatus = { name: string; lastStartedAt: Date; lastFinishedAt: Date | null; lastError: string | null };

export async function listJobStatus(): Promise<JobStatus[]> {
  return systemDb().workerHeartbeat.findMany({ orderBy: { name: "asc" }, select: { name: true, lastStartedAt: true, lastFinishedAt: true, lastError: true } });
}

/** Deletes long-dead sessions (refresh tokens cascade) and stale rate-limit windows. */
export async function purgeExpiredAuthData(now = new Date()): Promise<{ sessions: number; rateLimitBuckets: number }> {
  const db = systemDb();
  const cutoff = new Date(now.getTime() - SESSION_RETENTION_DAYS * DAY_MS);
  const sessions = await db.authSession.deleteMany({ where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] } });
  const buckets = await db.rateLimitBucket.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - DAY_MS) } } });
  return { sessions: sessions.count, rateLimitBuckets: buckets.count };
}
