import { z } from "zod";

/**
 * Website section registry (isomorphic). A page is a list of sections; each
 * section type has one schema and one renderer (src/components/storefront).
 * Tenants never supply HTML, CSS or JavaScript: text fields are plain text
 * rendered by our components, so there is nothing to sanitize.
 */

const text = (max: number, message = "Wajib diisi.") => z.string().trim().min(1, message).max(max, `Maksimal ${max} karakter.`);
const optionalText = (max: number) => z.string().trim().max(max, `Maksimal ${max} karakter.`).default("");
const sectionId = z.string().regex(/^[a-z0-9-]{1,40}$/, "ID bagian tidak valid.");
const mediaId = z.uuid("Gambar tidak valid.");

/** Image + mandatory alt text, or no image at all. */
const optionalImage = z
  .object({ mediaId, alt: text(150, "Teks alternatif gambar wajib diisi.") })
  .nullable()
  .default(null);

export const heroSection = z.object({
  id: sectionId,
  type: z.literal("hero"),
  heading: text(120),
  subheading: optionalText(300),
  image: optionalImage,
  /** Call to action derived from real data; no free-form URLs. */
  action: z.enum(["none", "products", "whatsapp", "contact"]).default("products"),
  actionLabel: optionalText(40),
});

const textBlock = z.discriminatedUnion("type", [
  z.object({ type: z.literal("paragraph"), text: text(2000) }),
  z.object({ type: z.literal("list"), items: z.array(text(300)).min(1).max(30) }),
]);

export const textSection = z.object({
  id: sectionId,
  type: z.literal("text"),
  heading: optionalText(120),
  blocks: z.array(textBlock).min(1, "Isi minimal satu paragraf.").max(30),
});

export const productsSection = z
  .object({
    id: sectionId,
    type: z.literal("products"),
    heading: text(120),
    source: z.enum(["latest", "category"]).default("latest"),
    categoryId: z.uuid().nullable().default(null),
    limit: z.number().int().min(2).max(24).default(8),
  })
  .refine((s) => s.source !== "category" || s.categoryId !== null, { message: "Pilih kategori.", path: ["categoryId"] });

export const categoriesSection = z.object({
  id: sectionId,
  type: z.literal("categories"),
  heading: text(120),
});

export const faqSection = z.object({
  id: sectionId,
  type: z.literal("faq"),
  heading: text(120),
  items: z
    .array(z.object({ question: text(200), answer: text(2000) }))
    .min(1, "Tambahkan minimal satu pertanyaan.")
    .max(30),
});

export const contactSection = z.object({
  id: sectionId,
  type: z.literal("contact"),
  heading: text(120),
  showHours: z.boolean().default(true),
});

export const imageTextSection = z.object({
  id: sectionId,
  type: z.literal("imageText"),
  heading: text(120),
  text: text(2000),
  image: z.object({ mediaId, alt: text(150, "Teks alternatif gambar wajib diisi.") }),
  imagePosition: z.enum(["left", "right"]).default("left"),
});

export const SECTION_SCHEMAS = {
  hero: heroSection,
  text: textSection,
  products: productsSection,
  categories: categoriesSection,
  faq: faqSection,
  contact: contactSection,
  imageText: imageTextSection,
} as const;

/** Any registered section; which types a website may use depends on its template release. */
export const sectionSchema = z.discriminatedUnion("type", [
  heroSection,
  textSection,
  productsSection,
  categoriesSection,
  faqSection,
  contactSection,
  imageTextSection,
]);

export type SectionType = keyof typeof SECTION_SCHEMAS;
export type Section = z.infer<typeof sectionSchema>;
export type SectionOf<T extends SectionType> = Extract<Section, { type: T }>;

export const SECTION_LABELS: Record<SectionType, { label: string; description: string }> = {
  hero: { label: "Sampul", description: "Judul besar, kalimat pembuka, gambar, dan tombol utama." },
  text: { label: "Teks", description: "Paragraf dan daftar poin." },
  products: { label: "Daftar produk", description: "Produk terbaru atau dari satu kategori." },
  categories: { label: "Daftar kategori", description: "Tautan ke setiap kategori produk." },
  faq: { label: "Tanya jawab (FAQ)", description: "Pertanyaan yang sering diajukan pelanggan." },
  contact: { label: "Kontak & jam buka", description: "Diambil otomatis dari profil bisnis." },
  imageText: { label: "Gambar & teks", description: "Gambar berdampingan dengan teks." },
};

/** Media ids referenced by sections (checked against the tenant on save). */
export function sectionMediaIds(section: Section): string[] {
  if (section.type === "hero") return section.image ? [section.image.mediaId] : [];
  if (section.type === "imageText") return [section.image.mediaId];
  return [];
}

export function sectionCategoryIds(section: Section): string[] {
  return section.type === "products" && section.categoryId ? [section.categoryId] : [];
}
