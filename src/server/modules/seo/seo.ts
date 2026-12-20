import { BUSINESS_CATEGORIES, type BusinessCategory } from "@/server/modules/business/categories";

/**
 * Central SEO service (docs/seo-geo.md). Pure functions over the SAME view
 * models the storefront renders, so metadata and structured data cannot
 * drift from visible content. Templates never build these themselves.
 */

// ─── View models (shared with the storefront renderers) ────────────────────

export type OpeningHoursEntry = { day: number; opens: string; closes: string };

export type BusinessVM = {
  name: string;
  tagline: string | null;
  description: string | null;
  category: BusinessCategory | null;
  logoUrl: string | null;
  coverUrl: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  email: string | null;
  address: { line: string | null; city: string | null; province: string | null; postalCode: string | null };
  geo: { latitude: number; longitude: number } | null;
  openingHours: OpeningHoursEntry[];
  socialLinks: string[];
  serviceAreas: string[];
};

export type Availability = "InStock" | "OutOfStock";

export type ProductVariantVM = {
  id: string;
  title: string;
  sku: string | null;
  price: number;
  compareAtPrice: number | null;
  /** null = not stock-tracked or a service. */
  available: number | null;
};

export type ProductVM = {
  name: string;
  slug: string;
  type: "PHYSICAL" | "SERVICE" | "DIGITAL";
  summary: string | null;
  description: string | null;
  category: { name: string; slug: string } | null;
  images: { url: string; alt: string; width: number; height: number }[];
  attributes: { name: string; value: string }[];
  variants: ProductVariantVM[];
  priceMin: number;
  priceMax: number;
  /** null for services (no stock concept). */
  availability: Availability | null;
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: Date;
};

// ─── URLs ──────────────────────────────────────────────────────────────────

/** Origin of a storefront host, e.g. https://toko.example.id */
export function storefrontOrigin(host: string, protocol: "http" | "https", port: string): string {
  return `${protocol}://${host}${port ? `:${port}` : ""}`;
}

/** Absolute URL on the storefront origin. Already-absolute URLs pass through. */
export function absoluteUrl(origin: string, path: string): string {
  return /^https?:\/\//.test(path) ? path : `${origin}${path}`;
}

// ─── Text ──────────────────────────────────────────────────────────────────

/** Shortens on a word boundary; returns null for empty input (the tag is then omitted). */
export function metaDescription(...candidates: (string | null | undefined)[]): string | null {
  const text = candidates.map((c) => c?.replace(/\s+/g, " ").trim()).find((c) => c);
  if (!text) return null;
  if (text.length <= 155) return text;
  const cut = text.slice(0, 155);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}

/** "{page} · {business}"; the home page uses the business name alone. */
export function pageTitle(business: string, page?: string | null): string {
  return page && page !== business ? `${page} · ${business}` : business;
}

// ─── JSON-LD ───────────────────────────────────────────────────────────────

type JsonLd = Record<string, unknown>;

const SCHEMA_DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const hasPhysicalAddress = (b: BusinessVM) => !!(b.address.line && b.address.city);

/**
 * Organization, or the most specific LocalBusiness subtype — only when the
 * business has a physical address. Fields are included only when they hold
 * real values.
 */
export function businessJsonLd(b: BusinessVM, origin: string): JsonLd {
  const local = hasPhysicalAddress(b);
  const type = local ? (b.category ? BUSINESS_CATEGORIES[b.category].schemaType : "LocalBusiness") : "Organization";
  const phone = b.phone ?? b.whatsappNumber;
  const data: JsonLd = {
    "@type": type,
    "@id": `${origin}/#bisnis`,
    name: b.name,
    url: `${origin}/`,
  };
  if (b.description) data.description = b.description;
  if (b.logoUrl) data.logo = absoluteUrl(origin, b.logoUrl);
  const image = b.coverUrl ?? b.logoUrl;
  if (image) data.image = absoluteUrl(origin, image);
  if (phone) data.telephone = `+${phone}`;
  if (b.email) data.email = b.email;
  if (b.socialLinks.length) data.sameAs = b.socialLinks;
  if (local) {
    data.address = {
      "@type": "PostalAddress",
      streetAddress: b.address.line,
      addressLocality: b.address.city,
      ...(b.address.province && { addressRegion: b.address.province }),
      ...(b.address.postalCode && { postalCode: b.address.postalCode }),
      addressCountry: "ID",
    };
    if (b.geo) data.geo = { "@type": "GeoCoordinates", latitude: b.geo.latitude, longitude: b.geo.longitude };
    if (b.openingHours.length) {
      data.openingHoursSpecification = b.openingHours.map((h) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: SCHEMA_DAYS[h.day],
        opens: h.opens,
        closes: h.closes,
      }));
    }
  }
  if (b.serviceAreas.length) data.areaServed = b.serviceAreas.map((name) => ({ "@type": "Place", name }));
  return data;
}

export function websiteJsonLd(b: BusinessVM, origin: string): JsonLd {
  return { "@type": "WebSite", "@id": `${origin}/#website`, name: b.name, url: `${origin}/`, inLanguage: "id-ID", publisher: { "@id": `${origin}/#bisnis` } };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[], origin: string): JsonLd {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: absoluteUrl(origin, item.path) })),
  };
}

/**
 * Product + Offer for goods; Service for services (never Product).
 * Ratings/reviews are never emitted: the platform has no verified reviews.
 */
export function productJsonLd(p: ProductVM, url: string, origin: string): JsonLd {
  const images = p.images.map((i) => absoluteUrl(origin, i.url));
  const description = p.description ?? p.summary;
  const price = (n: number) => String(n);
  if (p.type === "SERVICE") {
    return {
      "@type": "Service",
      name: p.name,
      url,
      ...(description && { description }),
      ...(images.length && { image: images }),
      provider: { "@id": `${origin}/#bisnis` },
      ...(p.category && { category: p.category.name }),
      offers:
        p.priceMin === p.priceMax
          ? { "@type": "Offer", price: price(p.priceMin), priceCurrency: "IDR", url }
          : { "@type": "AggregateOffer", lowPrice: price(p.priceMin), highPrice: price(p.priceMax), priceCurrency: "IDR", offerCount: p.variants.length },
    };
  }
  const availability = p.availability ? `https://schema.org/${p.availability}` : undefined;
  const sku = p.variants.length === 1 ? p.variants[0].sku : null;
  return {
    "@type": "Product",
    name: p.name,
    url,
    ...(description && { description }),
    ...(images.length && { image: images }),
    ...(sku && { sku }),
    ...(p.category && { category: p.category.name }),
    brand: { "@id": `${origin}/#bisnis` },
    ...(p.attributes.length && {
      additionalProperty: p.attributes.map((a) => ({ "@type": "PropertyValue", name: a.name, value: a.value })),
    }),
    offers:
      p.priceMin === p.priceMax
        ? { "@type": "Offer", price: price(p.priceMin), priceCurrency: "IDR", url, ...(availability && { availability }), seller: { "@id": `${origin}/#bisnis` } }
        : {
            "@type": "AggregateOffer",
            lowPrice: price(p.priceMin),
            highPrice: price(p.priceMax),
            priceCurrency: "IDR",
            offerCount: p.variants.length,
            ...(availability && { availability }),
          },
  };
}

/** Only for FAQ items that are rendered on the same page. */
export function faqJsonLd(items: { question: string; answer: string }[]): JsonLd | null {
  if (items.length === 0) return null;
  return {
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.question, acceptedAnswer: { "@type": "Answer", text: i.answer } })),
  };
}

/** One @graph document; `<` is escaped so content can never close the script tag. */
export function serializeJsonLd(nodes: (JsonLd | null)[]): string {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": nodes.filter(Boolean) }).replace(/</g, "\\u003c");
}

// ─── Text files ────────────────────────────────────────────────────────────

/** robots.txt. An unpublished site asks crawlers to stay away entirely. */
export function robotsTxt(origin: string, published: boolean): string {
  if (!published) return "User-agent: *\nDisallow: /\n";
  return ["User-agent: *", "Allow: /", "Disallow: /keranjang", "Disallow: /pesanan/", "Disallow: /api/", "", `Sitemap: ${origin}/sitemap.xml`, ""].join("\n");
}

export type SitemapEntry = { path: string; lastModified: Date };

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function sitemapXml(origin: string, entries: SitemapEntry[]): string {
  const urls = entries
    .map((e) => `  <url><loc>${xmlEscape(absoluteUrl(origin, e.path))}</loc><lastmod>${e.lastModified.toISOString()}</lastmod></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** llms.txt (llmstxt.org format): a factual summary built from published data only. */
export function llmsTxt(input: {
  origin: string;
  business: BusinessVM;
  pages: { title: string; path: string }[];
  categories: { name: string; slug: string }[];
  productCount: number;
}): string {
  const { business: b, origin } = input;
  const lines = [`# ${b.name}`, ""];
  const summary = b.tagline ?? b.description;
  if (summary) lines.push(`> ${summary.replace(/\s+/g, " ").trim()}`, "");
  if (b.description && b.description !== summary) lines.push(b.description.trim(), "");
  const facts: string[] = [];
  if (b.category) facts.push(`- Jenis usaha: ${BUSINESS_CATEGORIES[b.category].label}`);
  const place = [b.address.line, b.address.city, b.address.province].filter(Boolean).join(", ");
  if (place) facts.push(`- Alamat: ${place}`);
  if (b.serviceAreas.length) facts.push(`- Area layanan: ${b.serviceAreas.join(", ")}`);
  if (b.whatsappNumber) facts.push(`- WhatsApp: +${b.whatsappNumber}`);
  if (b.phone) facts.push(`- Telepon: +${b.phone}`);
  if (b.email) facts.push(`- Email: ${b.email}`);
  if (facts.length) lines.push("## Informasi bisnis", "", ...facts, "");
  lines.push("## Halaman utama", "");
  for (const p of input.pages) lines.push(`- [${p.title}](${absoluteUrl(origin, p.path)})`);
  lines.push("");
  if (input.categories.length) {
    lines.push("## Kategori produk", "");
    for (const c of input.categories) lines.push(`- [${c.name}](${absoluteUrl(origin, `/kategori/${c.slug}`)})`);
    lines.push("");
  }
  lines.push(`Jumlah produk yang ditampilkan: ${input.productCount}. Harga dan ketersediaan terbaru ada di halaman produk.`, "");
  return lines.join("\n");
}
