import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectDb, systemDb } from "@/server/db/clients";
import { createCategory } from "@/server/modules/catalog/category.service";
import { createProduct, updateProduct } from "@/server/modules/catalog/product.service";
import { productInputSchema, type ProductInput } from "@/server/modules/catalog/schemas";
import { getSeoChecklist } from "@/server/modules/seo/checklist.service";
import { businessJsonLd, faqJsonLd, productJsonLd, robotsTxt, serializeJsonLd, sitemapXml } from "@/server/modules/seo/seo";
import { matchStorefrontPath, routeStorefrontRequest } from "@/server/modules/storefront/router";
import { loadProduct, loadProductCards, loadSite, loadSitemapEntries } from "@/server/modules/storefront/storefront.service";
import { publishWebsite, saveWebsiteDraft } from "@/server/modules/website/website.service";
import { createTenantWithOwner, meta, uniq } from "./support/fixtures";

type Tenant = Awaited<ReturnType<typeof createTenantWithOwner>>;

const product = (overrides: Partial<Record<keyof ProductInput, unknown>> = {}): ProductInput =>
  productInputSchema.parse({ type: "PHYSICAL", status: "PUBLISHED", name: "Kopi Susu", variants: [{ title: "", sku: "KS-1", price: 18000 }], ...overrides });

const hostOf = async (tenantId: string) =>
  (await systemDb().tenantDomain.findFirstOrThrow({ where: { tenantId, isPrimary: true }, select: { hostname: true } })).hostname;

describe("storefront routing (tests #7, #13)", () => {
  let t: Tenant;
  let host: string;

  beforeAll(async () => {
    t = await createTenantWithOwner("etalase");
    host = await hostOf(t.tenant.id);
  });
  afterAll(disconnectDb);

  it("matches only the public URL structure", () => {
    expect(matchStorefrontPath("/")).toEqual({ kind: "home" });
    expect(matchStorefrontPath("/produk/kopi-susu")).toEqual({ kind: "product", slug: "kopi-susu" });
    expect(matchStorefrontPath("/kategori/minuman")).toEqual({ kind: "category", slug: "minuman" });
    expect(matchStorefrontPath("/tentang")).toEqual({ kind: "page", slug: "tentang" });
    expect(matchStorefrontPath("/sitemap.xml")).toEqual({ kind: "file" });
    expect(matchStorefrontPath("/produk/Kopi")).toEqual({ kind: "none" });
    expect(matchStorefrontPath("/a/b/c")).toEqual({ kind: "none" });
  });

  it("never renders for unknown, unverified or disabled domains, or suspended tenants (test #7)", async () => {
    expect(await routeStorefrontRequest(`tidak-ada-${uniq()}.platform.test`, "/", "")).toEqual({ kind: "not-found", tenantId: null });
    const pending = `toko-${uniq()}.example.com`;
    await systemDb().tenantDomain.create({ data: { tenantId: t.tenant.id, hostname: pending, type: "CUSTOM", status: "PENDING_VERIFICATION", verificationToken: "x" } });
    expect(await routeStorefrontRequest(pending, "/", "")).toEqual({ kind: "not-found", tenantId: null });
    await systemDb().tenantDomain.update({ where: { tenantId_hostname: { tenantId: t.tenant.id, hostname: pending } }, data: { status: "DISABLED" } });
    expect(await routeStorefrontRequest(pending, "/", "")).toEqual({ kind: "not-found", tenantId: null });
    // the app host and malformed hosts are never storefronts
    expect((await routeStorefrontRequest("app.platform.test", "/", "")).kind).toBe("not-found");
    expect((await routeStorefrontRequest("bad host", "/", "")).kind).toBe("not-found");

    const s = await createTenantWithOwner("ditangguhkan");
    await systemDb().tenant.update({ where: { id: s.tenant.id }, data: { status: "SUSPENDED" } });
    expect(await routeStorefrontRequest(await hostOf(s.tenant.id), "/", "")).toEqual({ kind: "not-found", tenantId: null });
  });

  it("redirects a verified secondary domain to the primary one with 301 semantics", async () => {
    const secondary = `www-${uniq()}.example.com`;
    await systemDb().tenantDomain.create({ data: { tenantId: t.tenant.id, hostname: secondary, type: "CUSTOM", status: "ACTIVE", verifiedAt: new Date() } });
    expect(await routeStorefrontRequest(secondary, "/produk", "?halaman=2")).toEqual({ kind: "redirect", location: `https://${host}/produk?halaman=2` });
  });

  it("before the first publish answers only the home page", async () => {
    expect(await routeStorefrontRequest(host, "/", "")).toEqual({ kind: "rewrite", tenantId: t.tenant.id, path: "/" });
    expect(await routeStorefrontRequest(host, "/robots.txt", "")).toMatchObject({ kind: "rewrite" });
    expect(await routeStorefrontRequest(host, "/produk", "")).toEqual({ kind: "not-found", tenantId: t.tenant.id });
  });

  it("after publishing, 404s missing/draft products and 301s renamed slugs (test #13)", async () => {
    await publishWebsite(t.ctx, meta);
    const live = await createProduct(t.ctx, product({ name: "Kopi Susu", slug: "kopi-susu" }), meta);
    await createProduct(t.ctx, product({ name: "Draf", slug: "draf", status: "DRAFT", variants: [{ title: "", sku: null, price: 1 }] }), meta);

    expect(await routeStorefrontRequest(host, "/produk", "")).toMatchObject({ kind: "rewrite" });
    expect(await routeStorefrontRequest(host, "/produk/kopi-susu", "")).toMatchObject({ kind: "rewrite", path: "/produk/kopi-susu" });
    expect(await routeStorefrontRequest(host, "/produk/draf", "")).toEqual({ kind: "not-found", tenantId: t.tenant.id });
    expect(await routeStorefrontRequest(host, "/produk/tidak-ada", "")).toEqual({ kind: "not-found", tenantId: t.tenant.id });
    expect(await routeStorefrontRequest(host, "/halaman-tidak-ditemukan", "")).toEqual({ kind: "not-found", tenantId: t.tenant.id });

    await updateProduct(t.ctx, live.id, product({ name: "Kopi Susu", slug: "kopi-susu-aren" }), meta);
    expect(await routeStorefrontRequest(host, "/produk/kopi-susu", "?a=1")).toEqual({ kind: "redirect", location: "/produk/kopi-susu-aren?a=1" });
    expect(await routeStorefrontRequest(host, "/produk/kopi-susu-aren", "")).toMatchObject({ kind: "rewrite" });
  });
});

describe("SEO output (tests #10, #11, #12)", () => {
  let t: Tenant;
  let host: string;

  beforeAll(async () => {
    t = await createTenantWithOwner("seo");
    host = await hostOf(t.tenant.id);
  });

  it("lists nothing in the sitemap before publish, then only published URLs (test #10)", async () => {
    const cat = await createCategory(t.ctx, { name: "Minuman", slug: null, description: null }, meta);
    const emptyCat = await createCategory(t.ctx, { name: "Kosong", slug: null, description: null }, meta);
    await createProduct(t.ctx, product({ name: "Teh Tarik", categoryId: cat.id }), meta);
    await createProduct(t.ctx, product({ name: "Rahasia", status: "DRAFT", variants: [{ title: "", sku: null, price: 1 }] }), meta);
    await createProduct(t.ctx, product({ name: "Lama", status: "ARCHIVED", variants: [{ title: "", sku: null, price: 1 }] }), meta);
    expect(await loadSitemapEntries(t.tenant.id)).toEqual([]);

    const draftPage = {
      theme: { palette: "hijau", font: "sans" },
      pages: [
        { id: "beranda", kind: "home", title: "Beranda", seoTitle: "", seoDescription: "", sections: [] },
        { id: "baru", kind: "custom", slug: "halaman-baru", showInNav: false, title: "Baru", seoTitle: "", seoDescription: "", sections: [] },
      ],
    };
    await publishWebsite(t.ctx, meta);
    // A page that exists only in the draft is not in the sitemap.
    await saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "1.1.0", content: draftPage }, meta);

    const paths = (await loadSitemapEntries(t.tenant.id)).map((e) => e.path);
    expect(paths).toContain("/");
    expect(paths).toContain("/produk/teh-tarik");
    expect(paths).toContain(`/kategori/${cat.slug}`);
    expect(paths).not.toContain(`/kategori/${emptyCat.slug}`);
    expect(paths.some((p) => p.includes("rahasia") || p.includes("lama"))).toBe(false);
    expect(paths).not.toContain("/halaman-baru");
    expect(await routeStorefrontRequest(host, "/halaman-baru", "")).toMatchObject({ kind: "not-found" });
  });

  it("builds canonical, sitemap and robots URLs from the primary domain (test #11)", async () => {
    const secondary = `alias-${uniq()}.example.com`;
    await systemDb().tenantDomain.create({ data: { tenantId: t.tenant.id, hostname: secondary, type: "CUSTOM", status: "ACTIVE", verifiedAt: new Date() } });
    const site = await loadSite(t.tenant.id);
    expect(site.origin).toBe(`https://${host}`);
    const xml = sitemapXml(site.origin, await loadSitemapEntries(t.tenant.id));
    expect(xml).toContain(`<loc>https://${host}/produk/teh-tarik</loc>`);
    expect(xml).not.toContain(secondary);
    expect(robotsTxt(site.origin, true)).toContain(`Sitemap: https://${host}/sitemap.xml`);
    expect(robotsTxt(site.origin, false)).toMatch(/^Disallow: \/$/m);
  });

  it("emits JSON-LD only from real, visible data (test #12)", async () => {
    const site = await loadSite(t.tenant.id);
    // No address → Organization, never an invented LocalBusiness.
    const org = businessJsonLd(site.business, site.origin);
    expect(org["@type"]).toBe("Organization");
    expect(org).not.toHaveProperty("address");
    expect(org).not.toHaveProperty("telephone");

    const tracked = await createProduct(t.ctx, product({ name: "Gula Aren", trackInventory: true, variants: [{ title: "", sku: "GA-1", price: 25000 }] }), meta);
    expect(tracked.id).toBeTruthy();
    const p = await loadProduct(t.tenant.id, "gula-aren");
    expect(p).not.toBeNull();
    if (!p) return;
    expect(p.availability).toBe("OutOfStock"); // tracked, no stock received
    const ld = productJsonLd(p, `${site.origin}/produk/gula-aren`, site.origin);
    const json = serializeJsonLd([ld]);
    expect(json).toContain('"price":"25000"');
    expect(json).toContain("https://schema.org/OutOfStock");
    expect(json).not.toMatch(/aggregateRating|review/i);

    expect(await loadProduct(t.tenant.id, "rahasia")).toBeNull();
    expect(faqJsonLd([])).toBeNull();
    expect(serializeJsonLd([{ "@type": "Thing", name: "</script><script>alert(1)</script>" }])).not.toContain("</script>");

    const cards = await loadProductCards(t.tenant.id, {});
    expect(cards.cards.map((c) => c.slug)).not.toContain("rahasia");
  });

  it("produces a rule-based checklist without any composite score", async () => {
    const list = await getSeoChecklist(t.ctx);
    expect(list).not.toHaveProperty("score");
    expect(list.published).toBe(true);
    expect(list.checks.find((c) => c.id === "business-address")?.status).toBe("warn");
    expect(list.checks.find((c) => c.id === "products-images")?.items).toContain("Teh Tarik");
  });
});
