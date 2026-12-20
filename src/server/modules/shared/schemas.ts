import { z } from "zod";
import { normalizeIndonesianPhone } from "@/lib/phone";

// Reusable field schemas. Isomorphic (used by API validation and forms).

/** Trimmed optional text: "" and whitespace become null. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maksimal ${max} karakter.`)
    .nullish()
    .transform((v) => (v ? v : null));

export const requiredText = (max: number, message = "Wajib diisi.") =>
  z.string().trim().min(1, message).max(max, `Maksimal ${max} karakter.`);

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .nullish()
  .transform((v) => (v ? v : null))
  .pipe(z.email("Format email tidak valid.").max(254).nullable());

export const optionalPhone = z
  .string()
  .trim()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const normalized = normalizeIndonesianPhone(v);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "Nomor telepon Indonesia tidak valid (contoh: 0812-3456-7890)." });
      return z.NEVER;
    }
    return normalized;
  });

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(120, "Maksimal 120 karakter.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Hanya huruf kecil, angka, dan tanda hubung.");

export const rupiah = z
  .number({ error: "Masukkan angka." })
  .int("Harga harus bilangan bulat rupiah.")
  .min(0, "Tidak boleh negatif.")
  .max(2_000_000_000, "Nilai terlalu besar.");

export const uuid = z.uuid("ID tidak valid.");

export const quantity = z
  .number({ error: "Masukkan angka." })
  .int("Jumlah harus bilangan bulat.")
  .max(1_000_000_000, "Jumlah terlalu besar.");

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  q: z.string().trim().max(100).catch(""),
});

export const PAGE_SIZE = 25;
