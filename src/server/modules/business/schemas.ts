import { z } from "zod";
import { optionalEmail, optionalPhone, optionalText, requiredText, uuid } from "@/server/modules/shared/schemas";
import { BUSINESS_CATEGORY_CODES, INDONESIAN_TIMEZONES, SOCIAL_PLATFORMS, type SocialPlatform } from "./categories";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format jam HH:MM.");

export const openingHoursSchema = z
  .array(
    z
      .object({ day: z.number().int().min(1).max(7), opens: time, closes: time })
      .refine((d) => d.opens < d.closes, { message: "Jam tutup harus setelah jam buka.", path: ["closes"] }),
  )
  .max(7)
  .refine((days) => new Set(days.map((d) => d.day)).size === days.length, "Hari tidak boleh ganda.");

const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "Gunakan tautan lengkap yang diawali https://");

// partialRecord: in Zod 4 an enum-keyed record would require every platform.
export const socialLinksSchema = z
  .partialRecord(z.enum(Object.keys(SOCIAL_PLATFORMS) as [SocialPlatform, ...SocialPlatform[]]), httpsUrl.or(z.literal("")))
  .transform((links) => Object.fromEntries(Object.entries(links).filter(([, v]) => v)) as Partial<Record<SocialPlatform, string>>);

const coordinate = (min: number, max: number) => z.number().min(min).max(max).nullish().transform((v) => v ?? null);

export const updateProfileSchema = z
  .object({
    name: requiredText(100, "Nama bisnis wajib diisi."),
    tagline: optionalText(120),
    description: optionalText(2000),
    category: z.enum(BUSINESS_CATEGORY_CODES).nullish().transform((v) => v ?? null),
    logoMediaId: uuid.nullish().transform((v) => v ?? null),
    coverMediaId: uuid.nullish().transform((v) => v ?? null),
    phone: optionalPhone,
    whatsappNumber: optionalPhone,
    email: optionalEmail,
    addressLine: optionalText(300),
    city: optionalText(100),
    province: optionalText(100),
    postalCode: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? v : null))
      .pipe(z.string().regex(/^\d{5}$/, "Kode pos 5 angka.").nullable()),
    latitude: coordinate(-11.5, 6.5),
    longitude: coordinate(94, 141.5),
    socialLinks: socialLinksSchema.default({}),
    openingHours: openingHoursSchema.default([]),
    serviceAreas: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    timezone: z.enum(Object.keys(INDONESIAN_TIMEZONES) as [keyof typeof INDONESIAN_TIMEZONES]),
  })
  .refine((v) => (v.latitude === null) === (v.longitude === null), {
    message: "Isi lintang dan bujur bersamaan.",
    path: ["longitude"],
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type OpeningHours = z.infer<typeof openingHoursSchema>;
