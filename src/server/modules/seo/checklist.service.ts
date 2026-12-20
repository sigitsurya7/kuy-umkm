import "server-only";
import { env } from "@/server/config/env";
import { withTenant } from "@/server/db/tenant-tx";
import { openingHoursSchema } from "@/server/modules/business/schemas";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { findRelease, parseContent } from "@/server/modules/website/templates";
import { storefrontOrigin } from "./seo";

/**
 * SEO & GEO checklist: deterministic rules over the tenant's real data.
 * There is deliberately no overall score — each rule states what it checks,
 * its threshold, and what to do. Thresholds are documented in
 * docs/seo-geo.md → Checklist rules and live in CHECKLIST_THRESHOLDS.
 */

export const CHECKLIST_THRESHOLDS = {
  /** Business description used for the home meta description, llms.txt and JSON-LD. */
  businessDescriptionMinChars: 50,
  /** Product description or summary shorter than this is "thin". */
  productTextMinChars: 50,
  /** How many offending items each rule lists by name. */
  listLimit: 10,
} as const;

export type CheckStatus = "pass" | "warn" | "fail";

export type Check = {
  id: string;
  group: "website" | "business" | "products" | "platform";
  status: CheckStatus;
  title: string;
  detail: string;
  /** Names of offending items (at most listLimit), when the rule is per-item. */
  items?: string[];
  /** Total offending items when items was truncated. */
  count?: number;
  /** Dashboard path (relative to /t/<slug>) where it can be fixed. */
  fix?: string;
};

export type SeoChecklist = {
  checks: Check[];
  siteUrl: string | null;
  llmsTxtEnabled: boolean;
  published: boolean;
};

const T = CHECKLIST_THRESHOLDS;

function perItem(base: Omit<Check, "status" | "items" | "count">, offenders: string[], passDetail: string, failStatus: CheckStatus = "warn"): Check {
  if (offenders.length === 0) return { ...base, status: "pass", detail: passDetail };
  return {
    ...base,
    status: failStatus,
    items: offenders.slice(0, T.listLimit),
    ...(offenders.length > T.listLimit && { count: offenders.length }),
  };
}

export async function getSeoChecklist(ctx: TenantContext): Promise<SeoChecklist> {
  authorize(ctx, "seo.manage");
  const tenantId = ctx.tenantId;
  return withTenant(tenantId, async (tx) => {
    const profile = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId } });
    const website = await tx.website.findUnique({ where: { tenantId }, include: { publishedRevision: true } });
    const domain = await tx.tenantDomain.findFirst({ where: { tenantId, isPrimary: true, status: "ACTIVE" }, select: { hostname: true } });
    const products = await tx.product.findMany({
      where: { tenantId, status: "PUBLISHED", deletedAt: null },
      select: { name: true, summary: true, description: true, seoTitle: true, _count: { select: { images: true, variants: { where: { isActive: true } } } } },
      orderBy: { name: "asc" },
    });
    const checks: Check[] = [];
    const rev = website?.publishedRevision ?? null;

    // ── Website ──
    checks.push(
      rev
        ? { id: "website-published", group: "website", status: "pass", title: "Website sudah terbit", detail: `Revisi #${rev.number} tayang.` }
        : { id: "website-published", group: "website", status: "fail", title: "Website belum terbit", detail: "Sebelum terbit, mesin pencari diminta tidak mengindeks situs (robots.txt: Disallow) dan hanya beranda yang dapat dibuka.", fix: "/website" },
    );
    if (rev && website && website.draftUpdatedAt > rev.createdAt) {
      checks.push({ id: "website-draft", group: "website", status: "warn", title: "Ada perubahan yang belum diterbitkan", detail: "Pengunjung dan mesin pencari masih melihat versi terbit terakhir.", fix: "/website" });
    }
    if (rev) {
      const release = findRelease(rev.templateKey, rev.templateVersion);
      const parsed = release ? parseContent(release, rev.content) : null;
      const pages = parsed?.success ? parsed.data.pages : [];
      const missing = pages.filter((p) => !p.seoDescription).map((p) => p.title);
      checks.push(
        perItem(
          { id: "page-descriptions", group: "website", title: "Deskripsi SEO halaman", detail: "Halaman berikut belum punya deskripsi SEO; deskripsi diambil otomatis dari teks pertama halaman.", fix: "/website" },
          missing,
          "Semua halaman punya deskripsi SEO sendiri.",
        ),
      );
    }

    // ── Business profile ──
    const descLen = profile.description?.trim().length ?? 0;
    checks.push(
      descLen >= T.businessDescriptionMinChars
        ? { id: "business-description", group: "business", status: "pass", title: "Deskripsi bisnis", detail: `${descLen} karakter.` }
        : { id: "business-description", group: "business", status: "warn", title: "Deskripsi bisnis terlalu pendek", detail: `Minimal ${T.businessDescriptionMinChars} karakter (sekarang ${descLen}). Dipakai untuk deskripsi beranda, llms.txt, dan data terstruktur.`, fix: "/profile" },
    );
    const hasAddress = !!(profile.addressLine && profile.city);
    checks.push(
      hasAddress
        ? { id: "business-address", group: "business", status: "pass", title: "Alamat lengkap", detail: "Situs ditandai sebagai LocalBusiness dengan alamat." }
        : { id: "business-address", group: "business", status: "warn", title: "Alamat belum lengkap", detail: "Isi alamat dan kota agar bisnis ditandai sebagai usaha lokal (LocalBusiness) — penting untuk pencarian sekitar. Usaha tanpa toko fisik boleh mengabaikan ini.", fix: "/profile" },
    );
    checks.push(
      profile.whatsappNumber || profile.phone
        ? { id: "business-contact", group: "business", status: "pass", title: "Kontak tersedia", detail: profile.whatsappNumber ? "Nomor WhatsApp terisi; tombol WhatsApp tampil di situs." : "Nomor telepon terisi." }
        : { id: "business-contact", group: "business", status: "warn", title: "Belum ada nomor WhatsApp atau telepon", detail: "Pembeli tidak punya cara menghubungi dari situs.", fix: "/profile" },
    );
    const hours = openingHoursSchema.safeParse(profile.openingHours);
    checks.push(
      hours.success && hours.data.length > 0
        ? { id: "business-hours", group: "business", status: "pass", title: "Jam buka terisi", detail: `${hours.data.length} hari terjadwal.` }
        : { id: "business-hours", group: "business", status: "warn", title: "Jam buka belum diisi", detail: "Jam buka tampil di halaman kontak dan data terstruktur.", fix: "/profile" },
    );
    checks.push(
      profile.logoMediaId
        ? { id: "business-logo", group: "business", status: "pass", title: "Logo terpasang", detail: "Dipakai di header situs dan data terstruktur." }
        : { id: "business-logo", group: "business", status: "warn", title: "Logo belum diunggah", detail: "Logo dipakai di header, ikon situs, dan data terstruktur.", fix: "/profile" },
    );

    // ── Products ──
    const visible = products.filter((p) => p._count.variants > 0);
    checks.push(
      visible.length > 0
        ? { id: "products-published", group: "products", status: "pass", title: "Produk tampil", detail: `${visible.length} produk terbit.` }
        : { id: "products-published", group: "products", status: "fail", title: "Belum ada produk terbit", detail: "Terbitkan produk (dengan minimal satu varian aktif) agar tampil di situs dan sitemap.", fix: "/products" },
    );
    if (visible.length > 0) {
      checks.push(
        perItem(
          { id: "products-images", group: "products", title: "Foto produk", detail: "Produk berikut belum punya foto.", fix: "/products" },
          visible.filter((p) => p._count.images === 0).map((p) => p.name),
          "Semua produk punya foto.",
        ),
      );
      const textLen = (p: (typeof visible)[number]) => Math.max(p.description?.trim().length ?? 0, p.summary?.trim().length ?? 0);
      checks.push(
        perItem(
          { id: "products-text", group: "products", title: "Deskripsi produk", detail: `Produk berikut belum punya ringkasan/deskripsi minimal ${T.productTextMinChars} karakter.`, fix: "/products" },
          visible.filter((p) => textLen(p) < T.productTextMinChars).map((p) => p.name),
          "Semua produk punya deskripsi yang cukup.",
        ),
      );
      const titles = new Map<string, string[]>();
      for (const p of visible) {
        const t = (p.seoTitle ?? p.name).trim().toLowerCase();
        titles.set(t, [...(titles.get(t) ?? []), p.name]);
      }
      checks.push(
        perItem(
          { id: "products-duplicate-titles", group: "products", title: "Judul produk unik", detail: "Beberapa produk memakai judul yang sama; mesin pencari sulit membedakannya.", fix: "/products" },
          [...titles.values()].filter((names) => names.length > 1).flat(),
          "Tidak ada judul produk yang sama.",
        ),
      );
    }

    // ── Platform (automatic) ──
    checks.push(
      domain
        ? { id: "platform-domain", group: "platform", status: "pass", title: "Domain utama aktif", detail: `URL kanonis memakai ${domain.hostname}.` }
        : { id: "platform-domain", group: "platform", status: "fail", title: "Tidak ada domain utama aktif", detail: "Situs tidak dapat dibuka. Hubungi admin platform." },
    );
    if (rev && domain) {
      checks.push({
        id: "platform-technical",
        group: "platform",
        status: "pass",
        title: "Teknis otomatis",
        detail: "sitemap.xml, robots.txt, URL kanonis, pengalihan 301 untuk slug yang berubah, dan data terstruktur (JSON-LD) dibuat otomatis dari data yang terbit.",
      });
    }

    const e = env();
    return {
      checks,
      siteUrl: domain ? storefrontOrigin(domain.hostname, e.STOREFRONT_PROTOCOL, e.STOREFRONT_PORT) : null,
      llmsTxtEnabled: website?.llmsTxtEnabled ?? true,
      published: !!rev,
    };
  });
}
