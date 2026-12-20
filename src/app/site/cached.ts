import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { checkoutAvailability } from "@/server/modules/commerce/checkout.service";
import * as store from "@/server/modules/storefront/storefront.service";
import type { Section } from "@/server/modules/website/sections";

/**
 * Cached storefront reads. Each entry is keyed by its arguments — always
 * including the tenant id — and tagged `site:<tenantId>`, which
 * src/server/http/api.ts invalidates after any successful tenant mutation.
 * cacheLife("minutes") bounds staleness for anything that changes without an
 * API mutation of that tenant (e.g. future background jobs).
 *
 * The cache lives in the memory of each Next.js process; see
 * docs/website-engine.md → Caching for the multi-process caveat.
 */

export const siteTag = (tenantId: string) => `site:${tenantId}`;
/** Every storefront entry; expired when a platform-wide input changes (plan entitlements). */
export const ALL_SITES_TAG = "site:*";

function tag(tenantId: string) {
  cacheTag(siteTag(tenantId), ALL_SITES_TAG);
  cacheLife("minutes");
}

export async function getSite(tenantId: string) {
  "use cache";
  tag(tenantId);
  return store.loadSite(tenantId);
}

export async function getProductCards(tenantId: string, categoryId: string | null, page: number) {
  "use cache";
  tag(tenantId);
  return store.loadProductCards(tenantId, { categoryId: categoryId ?? undefined, page });
}

export async function getSectionData(tenantId: string, sections: Section[]) {
  "use cache";
  tag(tenantId);
  const [products, media] = await Promise.all([store.loadSectionProducts(tenantId, sections), store.loadSectionMedia(tenantId, sections)]);
  return { products, media };
}

export async function getProduct(tenantId: string, slug: string) {
  "use cache";
  tag(tenantId);
  return store.loadProduct(tenantId, slug);
}

export async function getCategory(tenantId: string, slug: string) {
  "use cache";
  tag(tenantId);
  return store.loadCategory(tenantId, slug);
}

export async function getSitemapEntries(tenantId: string) {
  "use cache";
  tag(tenantId);
  return store.loadSitemapEntries(tenantId);
}

export async function getPublishedProductCount(tenantId: string) {
  "use cache";
  tag(tenantId);
  return store.countPublishedProducts(tenantId);
}

/** Which checkout channels are live (commerce settings change through the API, which invalidates the tag). */
export async function getCheckoutAvailability(tenantId: string) {
  "use cache";
  tag(tenantId);
  return checkoutAvailability(tenantId);
}
