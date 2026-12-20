import "server-only";
import { z } from "zod";

const hostname = z
  .string()
  .min(1)
  .regex(/^[a-z0-9.-]+$/, "must be a bare lower-case hostname without port");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_DATABASE_URL: z.url(),
  SYSTEM_DATABASE_URL: z.url(),
  AUTH_JWT_SECRET: z.string().min(32, "must be at least 32 characters"),
  DATA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64 encoded"),
  PLATFORM_ROOT_DOMAIN: hostname,
  PLATFORM_APP_HOST: hostname,
  APP_ORIGIN: z.url(),
  STOREFRONT_PROTOCOL: z.enum(["http", "https"]).default("https"),
  STOREFRONT_PORT: z
    .string()
    .regex(/^\d*$/)
    .default(""),
  /**
   * Where tenants point custom domains: a CNAME target for subdomains
   * (e.g. "domains.platform.co.id") and the server's IPv4 addresses for apex
   * domains. Optional: without them the dashboard shows only the ownership
   * (TXT) step and skips the routing check.
   */
  DOMAIN_CNAME_TARGET: z.preprocess((v) => (v === "" ? undefined : v), hostname.optional()),
  DOMAIN_A_RECORDS: z
    .string()
    .default("")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.ipv4())),
  /** "local": files under STORAGE_LOCAL_DIR (single server). "s3": any S3-compatible bucket (Cloudflare R2, AWS S3, MinIO). */
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().min(1).default(".data/uploads"),
  /** Empty for AWS S3; e.g. https://<account>.r2.cloudflarestorage.com for R2, http://127.0.0.1:9000 for MinIO. */
  S3_ENDPOINT: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),
  S3_REGION: z.string().min(1).default("auto"),
  S3_BUCKET: z.string().default(""),
  S3_ACCESS_KEY_ID: z.string().default(""),
  S3_SECRET_ACCESS_KEY: z.string().default(""),
  /** MinIO needs path-style URLs; R2 and AWS work with either. */
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
}).superRefine((e, ctx) => {
  if (e.STORAGE_DRIVER !== "s3") return;
  for (const key of ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const) {
    if (!e[key]) ctx.addIssue({ code: "custom", path: [key], message: "required when STORAGE_DRIVER=s3" });
  }
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/**
 * Validated on first use rather than at import time, so `next build` can
 * analyse modules without production secrets present.
 */
export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
      throw new Error(`Invalid environment configuration:\n${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}
