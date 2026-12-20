/**
 * Integration tests run against real PostgreSQL with the real migrations and
 * the real runtime roles — never a mocked Prisma client.
 *
 * - Default: an ephemeral embedded PostgreSQL cluster in a temp directory.
 * - CI: set TEST_DATABASE_URL (owner/superuser on a throwaway database) to use
 *   an existing server instead.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { seedReferenceData } from "../prisma/seed-data";
import { configureRuntimeRoles, ensureDatabase } from "../scripts/lib/db-roles";

const APP_PASSWORD = "test_app_pw";
const SYSTEM_PASSWORD = "test_system_pw";

export default async function setup() {
  let cluster: EmbeddedPostgres | undefined;
  let tmpDir: string | undefined;
  let ownerUrl = process.env.TEST_DATABASE_URL;

  if (!ownerUrl) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "umkm-test-pg-"));
    const port = 54_400 + Math.floor(Math.random() * 500);
    cluster = new EmbeddedPostgres({
      databaseDir: tmpDir,
      user: "postgres",
      password: "postgres",
      port,
      persistent: false,
      initdbFlags: ["--encoding=UTF8", "--locale=C"],
      onLog: () => {},
    });
    await cluster.initialise();
    await cluster.start();
    await ensureDatabase(`postgresql://postgres:postgres@localhost:${port}/postgres`, "umkm_test");
    ownerUrl = `postgresql://postgres:postgres@localhost:${port}/umkm_test`;
  }

  const url = new URL(ownerUrl);
  await configureRuntimeRoles(ownerUrl, { app: APP_PASSWORD, system: SYSTEM_PASSWORD });

  execFileSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: ownerUrl },
    stdio: "pipe",
  });

  const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: ownerUrl }) });
  await seedReferenceData(owner);
  await owner.$disconnect();

  const withRole = (user: string, password: string) => {
    const u = new URL(url);
    u.username = user;
    u.password = password;
    return u.toString();
  };

  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "umkm-test-uploads-"));

  Object.assign(process.env, {
    NODE_ENV: "test",
    STORAGE_DRIVER: "local",
    STORAGE_LOCAL_DIR: uploadsDir,
    TEST_OWNER_DATABASE_URL: ownerUrl,
    APP_DATABASE_URL: withRole("umkm_app", APP_PASSWORD),
    SYSTEM_DATABASE_URL: withRole("umkm_system", SYSTEM_PASSWORD),
    AUTH_JWT_SECRET: "test-secret-test-secret-test-secret-0123456789",
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    PLATFORM_ROOT_DOMAIN: "platform.test",
    PLATFORM_APP_HOST: "app.platform.test",
    APP_ORIGIN: "https://app.platform.test",
    STOREFRONT_PROTOCOL: "https",
    STOREFRONT_PORT: "",
  });

  return async () => {
    // A non-persistent cluster removes its own data directory on stop; this is
    // only a fallback. Windows may briefly keep files locked, so it must not throw.
    if (cluster) {
      try {
        await cluster.stop();
      } catch (error) {
        // Windows: the server can hold file locks for a moment after stopping,
        // making the package's own directory removal fail with EBUSY.
        if ((error as NodeJS.ErrnoException).code !== "EBUSY") throw error;
      }
    }
    fs.rmSync(uploadsDir, { recursive: true, force: true });
    if (tmpDir) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // Left for the OS temp cleaner.
      }
    }
  };
}
