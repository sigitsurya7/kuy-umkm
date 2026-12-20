import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Migrations run as the schema owner (DATABASE_URL). The application itself
// connects with the restricted roles described in docs/tenant-isolation.md.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
