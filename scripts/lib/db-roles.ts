import { Client } from "pg";

/**
 * Runtime roles (see docs/tenant-isolation.md):
 * - umkm_app:    used for all tenant-scoped work. Subject to Row Level Security.
 * - umkm_system: used only by modules that must work across tenants
 *                (authentication, hostname resolution, webhooks, platform admin).
 *
 * Migrations create the roles as NOLOGIN if missing and grant privileges.
 * This function, run with an administrative connection, enables login with the
 * given passwords. It is idempotent.
 */
export async function configureRuntimeRoles(
  adminConnectionString: string,
  passwords: { app: string; system: string },
): Promise<void> {
  const client = new Client({ connectionString: adminConnectionString });
  await client.connect();
  try {
    for (const [role, password, extra] of [
      ["umkm_app", passwords.app, "NOBYPASSRLS"],
      ["umkm_system", passwords.system, "BYPASSRLS"],
    ] as const) {
      const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
      if (exists.rowCount === 0) {
        await client.query(`CREATE ROLE ${role} NOLOGIN`);
      }
      // Identifiers are constants above; the password is passed as a literal via format().
      const { rows } = await client.query<{ sql: string }>(
        `SELECT format('ALTER ROLE ${role} LOGIN ${extra} NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', $1::text) AS sql`,
        [password],
      );
      await client.query(rows[0].sql);
    }
  } finally {
    await client.end();
  }
}

export async function ensureDatabase(adminConnectionString: string, database: string): Promise<void> {
  const client = new Client({ connectionString: adminConnectionString });
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
    if (exists.rowCount === 0) {
      if (!/^[a-z_][a-z0-9_]*$/.test(database)) throw new Error(`Invalid database name: ${database}`);
      await client.query(`CREATE DATABASE ${database}`);
    }
  } finally {
    await client.end();
  }
}
