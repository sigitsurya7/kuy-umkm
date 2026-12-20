/**
 * Pure hostname handling, shared by proxy.ts and the tenant resolver.
 * No I/O and no server-only import so the proxy can use it directly.
 */

/** Labels that can never be tenant subdomains or tenant slugs. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "app", "www", "api", "admin", "dashboard", "auth", "login", "register", "static", "assets",
  "cdn", "img", "images", "media", "mail", "email", "smtp", "ftp", "status", "help", "support",
  "docs", "blog", "billing", "pay", "payment", "checkout", "webhook", "webhooks", "platform",
  "root", "system", "internal", "test", "staging", "dev", "localhost",
]);

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Normalizes a Host header value: lower-case, strips port and trailing dot,
 * validates DNS label syntax. Returns null for anything malformed (IP literals
 * with brackets, userinfo, spaces, unicode, empty labels, …).
 */
export function normalizeHost(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let host = raw.trim().toLowerCase();
  if (host.length === 0 || host.length > 260) return null;
  const portMatch = host.match(/^(.*?)(:\d{1,5})$/);
  if (portMatch) host = portMatch[1];
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (host.length === 0 || host.length > 253) return null;
  const labels = host.split(".");
  if (!labels.every((l) => LABEL.test(l))) return null;
  return host;
}

export type HostConfig = { appHost: string; rootDomain: string };

export type HostClass =
  | { kind: "app" }
  | { kind: "platform-subdomain"; hostname: string; slug: string }
  | { kind: "custom"; hostname: string }
  | { kind: "invalid" };

export function classifyHost(rawHost: string | null | undefined, config: HostConfig): HostClass {
  const host = normalizeHost(rawHost);
  if (!host) return { kind: "invalid" };
  if (host === config.appHost) return { kind: "app" };
  if (host === config.rootDomain || host === `www.${config.rootDomain}`) return { kind: "invalid" };

  const suffix = `.${config.rootDomain}`;
  if (host.endsWith(suffix)) {
    const sub = host.slice(0, -suffix.length);
    // Only one level below the root; deeper names (a.b.root) are not tenant hosts.
    if (sub.includes(".") || RESERVED_SLUGS.has(sub)) return { kind: "invalid" };
    return { kind: "platform-subdomain", hostname: host, slug: sub };
  }
  return { kind: "custom", hostname: host };
}

/** Tenant slug rules; mirrors the tenants_slug_format CHECK constraint. */
export const SLUG_PATTERN = /^[a-z0-9]([a-z0-9-]{1,46}[a-z0-9])$/;

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && !slug.includes("--") && !RESERVED_SLUGS.has(slug);
}

/** Suggests a slug from a business name ("Toko Bunga Melati" → "toko-bunga-melati"). */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 48)
    .replace(/-+$/g, "");
}
