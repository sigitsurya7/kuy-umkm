import "server-only";
import { createHash } from "node:crypto";
import { env } from "@/server/config/env";
import { systemDb } from "@/server/db/clients";
import { classifyHost } from "@/server/modules/tenancy/hostname";
import { storefrontOrigin } from "@/server/modules/seo/seo";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * Storefront routing, run by src/proxy.ts for every storefront request.
 *
 * With Cache Components the page response starts streaming with status 200
 * before a page could call notFound(), so the HTTP status of every
 * storefront URL is decided here, before rendering:
 *
 *   unknown / unverified / disabled host, suspended tenant → 404 (no tenant)
 *   non-primary host of the tenant                         → 301 to the primary host
 *   (trailing slashes are already 308-redirected by Next.js before the proxy)
 *   existing page                                          → rewrite to /site/<tenantId>/…
 *   url_redirects match                                    → 301 to its target
 *   anything else                                          → 404 (tenant's not-found page)
 *
 * Reads use the system role (the tenant is not known yet). Every query is
 * scoped by the tenant id that the ACTIVE domain row resolved to.
 */

export type StorefrontRoute =
  | { kind: "rewrite"; tenantId: string; path: string }
  | { kind: "redirect"; location: string }
  | { kind: "not-found"; tenantId: string | null };

/** Internal path of the not-found page; also reserved as a page slug. */
export const NOT_FOUND_PATH = "/halaman-tidak-ditemukan";

/**
 * Request header the proxy sets (and strips from client requests) when it
 * renders the not-found page, so the layout can emit 404 metadata.
 */
export const NOT_FOUND_HEADER = "x-storefront-not-found";

/** Files served by route handlers; they decide their own status. */
const FILE_ROUTES = new Set(["/robots.txt", "/sitemap.xml", "/llms.txt"]);

type Match =
  | { kind: "home" | "products" | "contact" | "cart" | "store-api" }
  | { kind: "order"; token: string }
  | { kind: "product" | "category" | "page"; slug: string }
  | { kind: "file" }
  | { kind: "none" };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Buyer status-page token: 32 random bytes, base64url. */
const ORDER_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function matchStorefrontPath(pathname: string): Match {
  if (pathname === "/") return { kind: "home" };
  if (FILE_ROUTES.has(pathname)) return { kind: "file" };
  // Storefront API (cart quote, checkout, payment retry): handlers decide their own status.
  if (pathname.startsWith("/api/toko/")) return { kind: "store-api" };
  const parts = pathname.slice(1).split("/");
  if (parts.length === 1) {
    if (parts[0] === "produk") return { kind: "products" };
    if (parts[0] === "kontak") return { kind: "contact" };
    if (parts[0] === "keranjang") return { kind: "cart" };
    return SLUG.test(parts[0]) ? { kind: "page", slug: parts[0] } : { kind: "none" };
  }
  if (parts.length === 2 && parts[0] === "pesanan" && ORDER_TOKEN.test(parts[1])) return { kind: "order", token: parts[1] };
  if (parts.length === 2 && SLUG.test(parts[1])) {
    if (parts[0] === "produk") return { kind: "product", slug: parts[1] };
    if (parts[0] === "kategori") return { kind: "category", slug: parts[1] };
  }
  return { kind: "none" };
}

export async function routeStorefrontRequest(rawHost: string | null, pathname: string, search: string): Promise<StorefrontRoute> {
  const e = env();
  const host = classifyHost(rawHost, { appHost: e.PLATFORM_APP_HOST, rootDomain: e.PLATFORM_ROOT_DOMAIN });
  if (host.kind !== "platform-subdomain" && host.kind !== "custom") return { kind: "not-found", tenantId: null };

  const db = systemDb();
  // Only one row per hostname can be ACTIVE (partial unique index); unverified
  // claims by other tenants never resolve.
  const domain = await db.tenantDomain.findFirst({
    where: { hostname: host.hostname, status: "ACTIVE" },
    select: {
      tenantId: true,
      status: true,
      isPrimary: true,
      tenant: {
        select: {
          status: true,
          domains: { where: { isPrimary: true, status: "ACTIVE" }, select: { hostname: true }, take: 1 },
          website: { select: { publishedRevisionId: true, publishedPageSlugs: true } },
        },
      },
    },
  });
  if (!domain || domain.status !== "ACTIVE" || domain.tenant.status !== "ACTIVE") return { kind: "not-found", tenantId: null };
  const tenantId = domain.tenantId;

  const primary = domain.tenant.domains[0]?.hostname;
  if (!domain.isPrimary && primary) {
    return { kind: "redirect", location: `${storefrontOrigin(primary, e.STOREFRONT_PROTOCOL, e.STOREFRONT_PORT)}${pathname}${search}` };
  }

  const match = matchStorefrontPath(pathname);
  const rewrite: StorefrontRoute = { kind: "rewrite", tenantId, path: pathname };
  if (match.kind === "file") return rewrite;
  if (match.kind === "store-api") return rewrite;
  // A buyer's order page works even if the site was unpublished after the order.
  if (match.kind === "order") {
    const order = await db.order.findUnique({ where: { accessTokenHash: sha256(match.token) }, select: { tenantId: true } });
    return order?.tenantId === tenantId ? rewrite : { kind: "not-found", tenantId };
  }

  const website = domain.tenant.website;
  const published = !!website?.publishedRevisionId;
  // Before the first publish only the home URL answers (with a noindex
  // "being prepared" page); nothing else is public yet.
  if (!published) return match.kind === "home" ? rewrite : { kind: "not-found", tenantId };

  switch (match.kind) {
    case "home":
    case "products":
    case "contact":
    case "cart":
      return rewrite;
    case "page":
      if (website.publishedPageSlugs.includes(match.slug)) return rewrite;
      break;
    case "product": {
      const found = await db.product.findFirst({
        where: { tenantId, slug: match.slug, status: "PUBLISHED", deletedAt: null },
        select: { id: true },
      });
      if (found) return rewrite;
      break;
    }
    case "category": {
      const found = await db.productCategory.findFirst({ where: { tenantId, slug: match.slug }, select: { id: true } });
      if (found) return rewrite;
      break;
    }
    case "none":
      break;
  }

  const redirect = await db.urlRedirect.findUnique({
    where: { tenantId_fromPath: { tenantId, fromPath: pathname } },
    select: { toPath: true },
  });
  if (redirect && redirect.toPath !== pathname) return { kind: "redirect", location: `${redirect.toPath}${search}` };
  return { kind: "not-found", tenantId };
}
