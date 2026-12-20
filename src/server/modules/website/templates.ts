import { z } from "zod";
import { SECTION_LABELS, sectionSchema, type SectionType } from "./sections";

/**
 * Template releases (isomorphic). A release is immutable once listed here:
 * a website pins `key@version`, and the storefront always renders a
 * published revision with the release it was published with. Shipping a
 * change means adding a NEW release entry — never editing an existing one.
 * tests/website.test.ts snapshots every release's contract to enforce this.
 */

export const PALETTES = {
  hijau: { label: "Hijau daun", accent: "oklch(0.47 0.11 155)", accentSoft: "oklch(0.96 0.03 155)" },
  biru: { label: "Biru laut", accent: "oklch(0.46 0.13 250)", accentSoft: "oklch(0.96 0.03 250)" },
  merah: { label: "Merah bata", accent: "oklch(0.5 0.16 30)", accentSoft: "oklch(0.96 0.03 30)" },
  cokelat: { label: "Cokelat kopi", accent: "oklch(0.42 0.07 60)", accentSoft: "oklch(0.96 0.02 70)" },
  ungu: { label: "Ungu anggur", accent: "oklch(0.44 0.14 310)", accentSoft: "oklch(0.96 0.03 310)" },
  arang: { label: "Arang", accent: "oklch(0.3 0.01 260)", accentSoft: "oklch(0.96 0 0)" },
} as const;
export type Palette = keyof typeof PALETTES;

export const FONTS = { sans: "Modern (tanpa kait)", serif: "Klasik (berkait)" } as const;
export type FontStyle = keyof typeof FONTS;

export const themeSchema = z.object({
  palette: z.enum(Object.keys(PALETTES) as [Palette, ...Palette[]]),
  font: z.enum(["sans", "serif"]),
});
export type Theme = z.infer<typeof themeSchema>;

export type TemplateKey = "sederhana" | "hangat";

export type TemplateRelease = {
  readonly key: TemplateKey;
  readonly version: string;
  readonly name: string;
  readonly description: string;
  readonly changes: string;
  readonly sections: readonly SectionType[];
  readonly defaultTheme: Theme;
};

const BASE_SECTIONS = ["hero", "text", "products", "categories", "faq", "contact"] as const;

const RELEASE_DEFINITIONS: TemplateRelease[] = [
  {
    key: "sederhana",
    version: "1.0.0",
    name: "Sederhana",
    description: "Tata letak bersih dan lapang, cocok untuk toko dengan banyak produk.",
    changes: "Rilis pertama.",
    sections: BASE_SECTIONS,
    defaultTheme: { palette: "hijau", font: "sans" },
  },
  {
    key: "sederhana",
    version: "1.1.0",
    name: "Sederhana",
    description: "Tata letak bersih dan lapang, cocok untuk toko dengan banyak produk.",
    changes: "Menambahkan bagian Gambar & teks.",
    sections: [...BASE_SECTIONS, "imageText"],
    defaultTheme: { palette: "hijau", font: "sans" },
  },
  {
    key: "hangat",
    version: "1.0.0",
    name: "Hangat",
    description: "Huruf berkait dan nuansa hangat, cocok untuk kuliner, kerajinan, dan jasa.",
    changes: "Rilis pertama.",
    sections: [...BASE_SECTIONS, "imageText"],
    defaultTheme: { palette: "cokelat", font: "serif" },
  },
];

// Frozen so nothing at runtime can alter a released contract.
const RELEASES: readonly TemplateRelease[] = Object.freeze(
  RELEASE_DEFINITIONS.map((r) => Object.freeze({ ...r, sections: Object.freeze([...r.sections]), defaultTheme: Object.freeze({ ...r.defaultTheme }) })),
);

export function listReleases(): readonly TemplateRelease[] {
  return RELEASES;
}

export function findRelease(key: string, version: string): TemplateRelease | null {
  return RELEASES.find((r) => r.key === key && r.version === version) ?? null;
}

const compare = (a: string, b: string) => {
  const [x, y] = [a.split(".").map(Number), b.split(".").map(Number)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

/** Newest release per template key, for the template picker. */
export function latestReleases(): TemplateRelease[] {
  const latest = new Map<string, TemplateRelease>();
  for (const r of RELEASES) {
    const cur = latest.get(r.key);
    if (!cur || compare(r.version, cur.version) > 0) latest.set(r.key, r);
  }
  return [...latest.values()];
}

/** A newer release of the same template, if one exists. */
export function upgradeFor(key: string, version: string): TemplateRelease | null {
  const newer = RELEASES.filter((r) => r.key === key && compare(r.version, version) > 0).sort((a, b) => compare(b.version, a.version));
  return newer[0] ?? null;
}

// ─── Content document ───────────────────────────────────────────────────────

/** Paths the storefront owns; custom pages may not use them. */
export const RESERVED_PAGE_SLUGS = new Set([
  "produk",
  "kategori",
  "kontak",
  "keranjang",
  "pesanan",
  "media",
  "site",
  "api",
  "halaman-tidak-ditemukan",
  "sitemap",
  "robots",
  "llms",
  "keranjang",
  "checkout",
  "akun",
  "cari",
  "pesanan",
]);

const pageSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Alamat halaman wajib diisi.")
  .max(60, "Maksimal 60 karakter.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Hanya huruf kecil, angka, dan tanda hubung.")
  .refine((s) => !RESERVED_PAGE_SLUGS.has(s), "Alamat ini dipakai sistem. Pilih alamat lain.");

const pageBase = {
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  title: z.string().trim().min(1, "Judul halaman wajib diisi.").max(80),
  seoTitle: z.string().trim().max(70, "Maksimal 70 karakter.").default(""),
  seoDescription: z.string().trim().max(170, "Maksimal 170 karakter.").default(""),
};

const sections = z.array(sectionSchema).max(30, "Maksimal 30 bagian per halaman.");

const pageSchema = z.discriminatedUnion("kind", [
  z.object({ ...pageBase, kind: z.literal("home"), sections }),
  z.object({ ...pageBase, kind: z.literal("custom"), slug: pageSlug, showInNav: z.boolean().default(true), sections }),
]);

const baseContentSchema = z.object({ theme: themeSchema, pages: z.array(pageSchema).min(1).max(20, "Maksimal 20 halaman.") });

export type WebsiteContent = z.infer<typeof baseContentSchema>;
export type WebsitePage = WebsiteContent["pages"][number];

/** Content schema for one release: structure rules plus only that release's sections. */
export function contentSchema(release: TemplateRelease) {
  return baseContentSchema.superRefine((c, ctx) => {
    if (c.pages[0].kind !== "home" || c.pages.filter((p) => p.kind === "home").length !== 1) {
      ctx.addIssue({ code: "custom", path: ["pages"], message: "Halaman beranda harus ada tepat satu dan berada di urutan pertama." });
    }
    const slugs = c.pages.flatMap((p) => (p.kind === "custom" ? [p.slug] : []));
    slugs.forEach((s, i) => {
      if (slugs.indexOf(s) !== i) ctx.addIssue({ code: "custom", path: ["pages"], message: `Alamat halaman "/${s}" dipakai dua kali.` });
    });
    const ids = c.pages.flatMap((p) => [p.id, ...p.sections.map((s) => `${p.id}/${s.id}`)]);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["pages"], message: "ID halaman atau bagian ganda." });
    for (const p of c.pages) {
      for (const s of p.sections) {
        if (!release.sections.includes(s.type)) {
          ctx.addIssue({
            code: "custom",
            path: ["pages"],
            message: `Bagian "${SECTION_LABELS[s.type].label}" tidak tersedia di template ${release.name} ${release.version}.`,
          });
        }
      }
    }
  });
}

/** Validates content for a release. */
export function parseContent(release: TemplateRelease, input: unknown) {
  return contentSchema(release).safeParse(input);
}

/**
 * Starter content built only from facts the business entered — no invented
 * slogans, testimonials or FAQs. The owner edits it before publishing.
 */
export function starterContent(release: TemplateRelease, business: { name: string; tagline: string | null }): WebsiteContent {
  return {
    theme: { ...release.defaultTheme },
    pages: [
      {
        id: "beranda",
        kind: "home",
        title: "Beranda",
        seoTitle: "",
        seoDescription: "",
        sections: [
          { id: "sampul", type: "hero", heading: business.name, subheading: business.tagline ?? "", image: null, action: "products", actionLabel: "" },
          { id: "produk", type: "products", heading: "Produk kami", source: "latest", categoryId: null, limit: 8 },
          { id: "kontak", type: "contact", heading: "Hubungi kami", showHours: true },
        ],
      },
    ],
  };
}

/** Moves content to another release; fails if it uses sections the target lacks. */
export function migrateContent(content: WebsiteContent, target: TemplateRelease): { ok: true; content: WebsiteContent } | { ok: false; unsupported: SectionType[] } {
  const used = new Set(content.pages.flatMap((p) => p.sections.map((s) => s.type)));
  const unsupported = [...used].filter((t) => !target.sections.includes(t));
  if (unsupported.length) return { ok: false, unsupported };
  return { ok: true, content };
}
