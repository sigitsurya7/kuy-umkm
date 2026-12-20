import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/server/config/env";

/**
 * Two Prisma clients, two PostgreSQL roles (docs/tenant-isolation.md):
 *
 * - appDb    → umkm_app. Row Level Security applies. Only usable through
 *              withTenant(), which pins the tenant for the transaction.
 * - systemDb → umkm_system. Bypasses RLS. Reserved for code that legitimately
 *              spans tenants: authentication, hostname resolution, webhooks,
 *              platform administration. Import it only from those modules.
 */
type Clients = { app: PrismaClient; system: PrismaClient };

const globalForDb = globalThis as unknown as { __umkmDb?: Clients };

function create(): Clients {
  const e = env();
  return {
    app: new PrismaClient({ adapter: new PrismaPg({ connectionString: e.APP_DATABASE_URL }) }),
    system: new PrismaClient({ adapter: new PrismaPg({ connectionString: e.SYSTEM_DATABASE_URL }) }),
  };
}

function clients(): Clients {
  // Reuse across hot reloads in development to avoid exhausting connections.
  globalForDb.__umkmDb ??= create();
  return globalForDb.__umkmDb;
}

export const appDb = () => clients().app;
export const systemDb = () => clients().system;

export async function disconnectDb() {
  if (!globalForDb.__umkmDb) return;
  await Promise.all([globalForDb.__umkmDb.app.$disconnect(), globalForDb.__umkmDb.system.$disconnect()]);
  globalForDb.__umkmDb = undefined;
}
