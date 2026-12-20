import { z } from "zod";
import { optionalText, requiredText, rupiah, slugSchema, uuid } from "@/server/modules/shared/schemas";

const optionalSlug = slugSchema
  .or(z.literal(""))
  .nullish()
  .transform((v) => (v ? v : null));

export const categoryInputSchema = z.object({
  name: requiredText(80, "Nama kategori wajib diisi."),
  slug: optionalSlug,
  description: optionalText(1000),
});

const variantSchema = z
  .object({
    id: uuid.optional(),
    title: z.string().trim().max(80).default(""),
    sku: z
      .string()
      .trim()
      .max(64)
      .regex(/^[A-Za-z0-9._\-/]*$/, "SKU hanya huruf, angka, titik, garis bawah, garis miring, dan tanda hubung.")
      .nullish()
      .transform((v) => (v ? v : null)),
    price: rupiah,
    compareAtPrice: rupiah.nullish().transform((v) => v ?? null),
    weightGrams: z.number().int().min(0).max(1_000_000).nullish().transform((v) => v ?? null),
  })
  .refine((v) => v.compareAtPrice === null || v.compareAtPrice > v.price, {
    message: "Harga coret harus lebih tinggi dari harga jual.",
    path: ["compareAtPrice"],
  });

export const productInputSchema = z
  .object({
    type: z.enum(["PHYSICAL", "SERVICE", "DIGITAL"]),
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
    name: requiredText(150, "Nama produk wajib diisi."),
    slug: optionalSlug,
    summary: optionalText(300),
    description: optionalText(10_000),
    categoryId: uuid.nullish().transform((v) => v ?? null),
    trackInventory: z.boolean().default(false),
    seoTitle: optionalText(70),
    seoDescription: optionalText(170),
    variants: z.array(variantSchema).min(1, "Minimal satu varian.").max(100),
    attributes: z
      .array(z.object({ name: requiredText(60), value: requiredText(300) }))
      .max(50)
      .default([]),
    images: z
      .array(z.object({ mediaId: uuid, alt: requiredText(150, "Teks alternatif gambar wajib diisi.") }))
      .max(15, "Maksimal 15 gambar.")
      .default([]),
  })
  .superRefine((p, ctx) => {
    if (p.variants.length > 1) {
      const titles = p.variants.map((v) => v.title.toLowerCase());
      p.variants.forEach((v, i) => {
        if (!v.title) ctx.addIssue({ code: "custom", path: ["variants", i, "title"], message: "Nama varian wajib diisi." });
        else if (titles.indexOf(v.title.toLowerCase()) !== i)
          ctx.addIssue({ code: "custom", path: ["variants", i, "title"], message: "Nama varian tidak boleh sama." });
      });
    }
    const skus = p.variants.map((v) => v.sku?.toLowerCase()).filter(Boolean);
    if (new Set(skus).size !== skus.length) {
      ctx.addIssue({ code: "custom", path: ["variants"], message: "SKU antar varian tidak boleh sama." });
    }
    if (new Set(p.images.map((i) => i.mediaId)).size !== p.images.length) {
      ctx.addIssue({ code: "custom", path: ["images"], message: "Gambar yang sama dipilih dua kali." });
    }
  })
  // Services are never stock-tracked (also a database CHECK).
  .transform((p) => ({ ...p, trackInventory: p.type === "SERVICE" ? false : p.trackInventory }));

export const productListQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  q: z.string().trim().max(100).catch(""),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional().catch(undefined),
  categoryId: uuid.optional().catch(undefined),
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type ProductInput = z.infer<typeof productInputSchema>;
export type ProductListQuery = z.infer<typeof productListQuery>;
