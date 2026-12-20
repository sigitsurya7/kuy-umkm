import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { storefrontPaths } from "@/lib/storefront-paths";
import { env } from "@/server/config/env";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { BUSINESS_CATEGORIES, INDONESIAN_TIMEZONES, SOCIAL_PLATFORMS, type BusinessCategory } from "@/server/modules/business/categories";
import { openingHoursSchema, socialLinksSchema } from "@/server/modules/business/schemas";
import { mediaUrl } from "@/server/modules/media/media.service";
import type { Availability, BusinessVM, ProductVM, SitemapEntry } from "@/server/modules/seo/seo";
import { storefrontOrigin } from "@/server/modules/seo/seo";
import { loadPublishedWebsite } from "@/server/modules/website/website.service";
import { sectionMediaIds, type Section } from "@/server/modules/website/sections";

/**
 * Read models for the public storefront. Every function takes the tenant id
 * the proxy resolved from an ACTIVE domain, and reads through withTenant()
 * (RLS applies). Only published, non-deleted catalog data is ever returned.
 * Uncached here; src/app/site/cached.ts adds per-tenant caching.
 */

export const PRODUCTS_PER_PAGE = 24;

export type ProductCardVM = {
  name: string;
  slug: string;
  type: "PHYSICAL" | "SERVICE" | "DIGITAL";
  priceMin: number;
  priceMax: number;
  compareAtPrice: number | null;
  image: { url: string; alt: string; width: number; height: number } | null;
  availability: Availability | null;
};

export type NavItem = { label: string; path: string };

export type SiteVM = {
  tenantId: string;
  origin: string;
  business: BusinessVM;
  published: Awaited<ReturnType<typeof loadPublishedWebsite>>;
  categories: { id: string; name: string; slug: string; productCount: number }[];
  nav: NavItem[];
  social: { label: string; url: string }[];
  /** e.g. "WIB (Jakarta)"; opening hours are in the business's own time zone. */
  timezoneLabel: string;
};

const livePublished = { deletedAt: null, status: "PUBLISHED" } as const satisfies Prisma.ProductWhereInput;

const isBusinessCategory = (v: string | null): v is BusinessCategory => v !== null && Object.hasOwn(BUSINESS_CATEGORIES, v);

function timezoneLabel(tz: string): string {
  for (const [key, label] of Object.entries(INDONESIAN_TIMEZONES)) if (key === tz) return label;
  return tz;
}

/** Social links in the fixed platform order, with display labels. Invalid stored JSON yields none. */
function socialProfiles(raw: Prisma.JsonValue): { label: string; url: string }[] {
  const links = socialLinksSchema.catch({}).parse(raw);
  return Object.entries(SOCIAL_PLATFORMS).flatMap(([key, label]) => {
    const url = Object.entries(links).find(([k]) => k === key)?.[1];
    return url ? [{ label, url }] : [];
  });
}

async function primaryOrigin(tx: TenantTx, tenantId: string): Promise<string> {
  const d = await tx.tenantDomain.findFirst({ where: { tenantId, isPrimary: true, status: "ACTIVE" }, select: { hostname: true } });
  if (!d) throw new Error(`Tenant ${tenantId} has no active primary domain`);
  const e = env();
  return storefrontOrigin(d.hostname, e.STOREFRONT_PROTOCOL, e.STOREFRONT_PORT);
}

function toBusinessVM(p: Prisma.BusinessProfileGetPayload<{ include: { logo: true; cover: true } }>): BusinessVM {
  const category = isBusinessCategory(p.category) ? p.category : null;
  return {
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    category,
    logoUrl: p.logo ? mediaUrl(p.logo.objectKey) : null,
    coverUrl: p.cover ? mediaUrl(p.cover.objectKey) : null,
    phone: p.phone,
    whatsappNumber: p.whatsappNumber,
    email: p.email,
    address: { line: p.addressLine, city: p.city, province: p.province, postalCode: p.postalCode },
    geo: p.latitude !== null && p.longitude !== null ? { latitude: Number(p.latitude), longitude: Number(p.longitude) } : null,
    openingHours: openingHoursSchema.catch([]).parse(p.openingHours),
    socialLinks: socialProfiles(p.socialLinks).map((s) => s.url),
    serviceAreas: p.serviceAreas,
  };
}

export async function loadSite(tenantId: string): Promise<SiteVM> {
  return withTenant(tenantId, async (tx) => {
    const profile = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId }, include: { logo: true, cover: true } });
    const origin = await primaryOrigin(tx, tenantId);
    const published = await loadPublishedWebsite(tx, tenantId);
    const categories = await tx.productCategory.findMany({
      where: { tenantId },
      orderBy: [{ position: "asc" }, { name: "asc" }],
      select: { id: true, name: true, slug: true, _count: { select: { products: { where: livePublished } } } },
    });
    const nav: NavItem[] = [
      { label: "Beranda", path: storefrontPaths.home() },
      { label: "Produk", path: storefrontPaths.products() },
      ...(published?.content.pages ?? []).flatMap((p) => (p.kind === "custom" && p.showInNav ? [{ label: p.title, path: storefrontPaths.page(p.slug) }] : [])),
      { label: "Kontak", path: storefrontPaths.contact() },
    ];
    return {
      tenantId,
      origin,
      business: toBusinessVM(profile),
      published,
      categories: categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, productCount: c._count.products })),
      nav,
      social: socialProfiles(profile.socialLinks),
      timezoneLabel: timezoneLabel(profile.timezone),
    };
  });
}

/** Sum of (on_hand − reserved) per variant over all warehouses. */
async function availableByVariant(tx: TenantTx, tenantId: string, variantIds: string[]) {
  if (variantIds.length === 0) return new Map<string, number>();
  const rows = await tx.inventoryBalance.groupBy({
    by: ["variantId"],
    where: { tenantId, variantId: { in: variantIds } },
    _sum: { onHand: true, reserved: true },
  });
  return new Map(rows.map((r) => [r.variantId, (r._sum.onHand ?? 0) - (r._sum.reserved ?? 0)]));
}

function availabilityOf(type: string, tracked: boolean, available: (number | null)[]): Availability | null {
  if (type === "SERVICE") return null;
  if (!tracked) return "InStock";
  return available.some((a) => (a ?? 0) > 0) ? "InStock" : "OutOfStock";
}

const cardInclude = {
  variants: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, price: true, compareAtPrice: true } },
  images: { orderBy: { position: "asc" }, take: 1, select: { alt: true, media: { select: { objectKey: true, width: true, height: true } } } },
} satisfies Prisma.ProductInclude;

type CardRow = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;

async function toCards(tx: TenantTx, tenantId: string, rows: CardRow[]): Promise<ProductCardVM[]> {
  const tracked = rows.filter((p) => p.trackInventory).flatMap((p) => p.variants.map((v) => v.id));
  const stock = await availableByVariant(tx, tenantId, tracked);
  return rows
    .filter((p) => p.variants.length > 0)
    .map((p) => {
      const prices = p.variants.map((v) => v.price);
      const priceMin = Math.min(...prices);
      const cheapest = p.variants.find((v) => v.price === priceMin);
      const img = p.images[0];
      return {
        name: p.name,
        slug: p.slug,
        type: p.type,
        priceMin,
        priceMax: Math.max(...prices),
        compareAtPrice: prices.length === 1 ? (cheapest?.compareAtPrice ?? null) : null,
        image: img ? { url: mediaUrl(img.media.objectKey), alt: img.alt, width: img.media.width, height: img.media.height } : null,
        availability: availabilityOf(p.type, p.trackInventory, p.variants.map((v) => stock.get(v.id) ?? 0)),
      };
    });
}

export async function loadProductCards(tenantId: string, opts: { categoryId?: string; page?: number; limit?: number }) {
  const limit = opts.limit ?? PRODUCTS_PER_PAGE;
  const page = opts.page ?? 1;
  return withTenant(tenantId, async (tx) => {
    const where: Prisma.ProductWhereInput = { tenantId, ...livePublished, ...(opts.categoryId && { categoryId: opts.categoryId }) };
    const total = await tx.product.count({ where });
    const rows = await tx.product.findMany({ where, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit, include: cardInclude });
    return { cards: await toCards(tx, tenantId, rows), total, page, pageCount: Math.max(1, Math.ceil(total / limit)) };
  });
}

/** Product cards for every "products" section on a page, keyed by section id. */
export async function loadSectionProducts(tenantId: string, sections: Section[]): Promise<Record<string, ProductCardVM[]>> {
  const result: Record<string, ProductCardVM[]> = {};
  for (const s of sections) {
    if (s.type !== "products") continue;
    // A deleted category renders an empty section instead of failing the page.
    const { cards } = await loadProductCards(tenantId, { categoryId: s.source === "category" ? (s.categoryId ?? undefined) : undefined, limit: s.limit });
    result[s.id] = s.source === "category" && !s.categoryId ? [] : cards;
  }
  return result;
}

export async function loadProduct(tenantId: string, slug: string): Promise<ProductVM | null> {
  return withTenant(tenantId, async (tx) => {
    const p = await tx.product.findFirst({
      where: { tenantId, slug, ...livePublished },
      include: {
        category: { select: { name: true, slug: true } },
        variants: { where: { isActive: true }, orderBy: { position: "asc" } },
        attributes: { orderBy: { position: "asc" } },
        images: { orderBy: { position: "asc" }, include: { media: { select: { objectKey: true, width: true, height: true } } } },
      },
    });
    if (!p || p.variants.length === 0) return null;
    const stock = p.trackInventory ? await availableByVariant(tx, tenantId, p.variants.map((v) => v.id)) : null;
    const variants = p.variants.map((v) => ({
      id: v.id,
      title: v.title,
      sku: v.sku,
      price: v.price,
      compareAtPrice: v.compareAtPrice,
      available: stock ? Math.max(0, stock.get(v.id) ?? 0) : null,
    }));
    const prices = variants.map((v) => v.price);
    return {
      name: p.name,
      slug: p.slug,
      type: p.type,
      summary: p.summary,
      description: p.description,
      category: p.category,
      images: p.images.map((i) => ({ url: mediaUrl(i.media.objectKey), alt: i.alt, width: i.media.width, height: i.media.height })),
      attributes: p.attributes.map((a) => ({ name: a.name, value: a.value })),
      variants,
      priceMin: Math.min(...prices),
      priceMax: Math.max(...prices),
      availability: availabilityOf(p.type, p.trackInventory, variants.map((v) => v.available)),
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      updatedAt: p.updatedAt,
    };
  });
}

export async function loadCategory(tenantId: string, slug: string) {
  return withTenant(tenantId, (tx) =>
    tx.productCategory.findFirst({ where: { tenantId, slug }, select: { id: true, name: true, slug: true, description: true } }),
  );
}

/**
 * Sitemap entries: only published, canonical, indexable URLs. Draft,
 * archived and deleted products, empty categories, and paginated or filtered
 * URLs are never listed. An unpublished website has no entries.
 */
export async function loadSitemapEntries(tenantId: string): Promise<SitemapEntry[]> {
  return withTenant(tenantId, async (tx) => {
    const website = await loadPublishedWebsite(tx, tenantId);
    if (!website) return [];
    const products = await tx.product.findMany({ where: { tenantId, ...livePublished }, select: { slug: true, updatedAt: true }, orderBy: { slug: "asc" } });
    const categories = await tx.productCategory.findMany({
      where: { tenantId, products: { some: livePublished } },
      select: { slug: true, updatedAt: true },
      orderBy: { slug: "asc" },
    });
    const profile = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId }, select: { updatedAt: true } });
    const siteUpdated = new Date(Math.max(website.publishedAt.getTime(), profile.updatedAt.getTime()));
    const latestProduct = products.reduce((m, p) => (p.updatedAt > m ? p.updatedAt : m), siteUpdated);
    return [
      { path: storefrontPaths.home(), lastModified: siteUpdated },
      { path: storefrontPaths.products(), lastModified: latestProduct },
      { path: storefrontPaths.contact(), lastModified: profile.updatedAt },
      ...website.content.pages.flatMap((p) => (p.kind === "custom" ? [{ path: storefrontPaths.page(p.slug), lastModified: website.publishedAt }] : [])),
      ...categories.map((c) => ({ path: storefrontPaths.category(c.slug), lastModified: c.updatedAt })),
      ...products.map((p) => ({ path: storefrontPaths.product(p.slug), lastModified: p.updatedAt })),
    ];
  });
}

export type MediaMap = Record<string, { url: string; width: number; height: number }>;

/** Images referenced by sections, keyed by media id. Unknown ids are absent (the section skips the image). */
export async function loadSectionMedia(tenantId: string, sections: Section[]): Promise<MediaMap> {
  const ids = [...new Set(sections.flatMap(sectionMediaIds))];
  if (ids.length === 0) return {};
  const rows = await withTenant(tenantId, (tx) =>
    tx.mediaAsset.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, objectKey: true, width: true, height: true } }),
  );
  return Object.fromEntries(rows.map((m) => [m.id, { url: mediaUrl(m.objectKey), width: m.width, height: m.height }]));
}

export async function countPublishedProducts(tenantId: string): Promise<number> {
  return withTenant(tenantId, (tx) => tx.product.count({ where: { tenantId, ...livePublished } }));
}
