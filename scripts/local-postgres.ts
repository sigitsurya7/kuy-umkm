/**
 * Local development PostgreSQL using real PostgreSQL binaries from the
 * `embedded-postgres` package (no Docker or system install needed).
 *
 *   npm run db:local     — start the cluster and keep it running (Ctrl+C to stop)
 *
 * Production and CI use a regular PostgreSQL server via DATABASE_URL instead.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { configureRuntimeRoles, ensureDatabase } from "./lib/db-roles";

const port = Number(process.env.LOCAL_PG_PORT ?? 54329);
const dataDir = path.resolve(".data/postgres");
const adminUser = "postgres";
const adminPassword = process.env.LOCAL_PG_PASSWORD ?? "postgres";

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: adminUser,
    password: adminPassword,
    port,
    persistent: true,
    // Without explicit flags initdb inherits the Windows code page (WIN1252),
    // which cannot store arbitrary Unicode product names.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });

  if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
    console.log(`Initialising PostgreSQL cluster in ${dataDir}`);
    await pg.initialise();
  }
  await pg.start();

  const adminUrl = `postgresql://${adminUser}:${encodeURIComponent(adminPassword)}@localhost:${port}/postgres`;
  await ensureDatabase(adminUrl, "umkm_dev");
  await configureRuntimeRoles(adminUrl, {
    app: required("DB_APP_PASSWORD"),
    system: required("DB_SYSTEM_PASSWORD"),
  });

  console.log(`PostgreSQL running on localhost:${port} (database umkm_dev). Ctrl+C to stop.`);

  const shutdown = async () => {
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  setInterval(() => {}, 1 << 30);
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set in .env`);
  return value;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
