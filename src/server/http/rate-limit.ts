import "server-only";
import { systemDb } from "@/server/db/clients";
import { AppError } from "@/server/errors";

/**
 * Fixed-window counter in PostgreSQL. Shared by every app instance, so limits
 * hold under a PM2 cluster without introducing Redis for this alone.
 * Cost: one upsert per limited request — only applied to sensitive endpoints.
 */
export async function enforceRateLimit(key: string, limit: number, windowSeconds: number): Promise<void> {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);

  const rows = await systemDb().$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limit_buckets (key, window_start, count)
    VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limit_buckets.count + 1
    RETURNING count`;

  // Opportunistic cleanup of expired windows (~1% of calls).
  if (Math.random() < 0.01) {
    await systemDb().$executeRaw`DELETE FROM rate_limit_buckets WHERE window_start < now() - interval '1 day'`;
  }

  if (rows[0].count > limit) {
    throw new AppError("RATE_LIMITED", "Terlalu banyak percobaan. Coba lagi beberapa saat lagi.", {
      retryAfterSeconds: Math.ceil((windowStart.getTime() + windowMs - Date.now()) / 1000),
    });
  }
}
