import { z } from "zod";
import { optionalEmail, optionalText, requiredText, rupiah, uuid } from "@/server/modules/shared/schemas";
import { normalizeIndonesianPhone } from "@/lib/phone";

/** Isomorphic input schemas for checkout and commerce settings. */

export const MAX_CART_LINES = 50;
export const MAX_LINE_QUANTITY = 999;

export const cartLineSchema = z.object({
  variantId: uuid,
  quantity: z.number().int().min(1, "Minimal 1.").max(MAX_LINE_QUANTITY, `Maksimal ${MAX_LINE_QUANTITY}.`),
});

export const cartSchema = z.object({
  lines: z.array(cartLineSchema).min(1, "Keranjang kosong.").max(MAX_CART_LINES, `Maksimal ${MAX_CART_LINES} produk.`),
});

const requiredPhone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeIndonesianPhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Nomor WhatsApp tidak valid (contoh: 0812-3456-7890)." });
      return z.NEVER;
    }
    return n;
  });

export const checkoutSchema = cartSchema.extend({
  channel: z.enum(["WHATSAPP", "ONLINE"]),
  customer: z.object({
    name: requiredText(120, "Nama wajib diisi."),
    phone: requiredPhone,
    email: optionalEmail,
  }),
  shippingMethodId: uuid.nullable().default(null),
  address: z
    .object({
      line: requiredText(300, "Alamat wajib diisi."),
      city: requiredText(80, "Kota/kabupaten wajib diisi."),
      province: optionalText(80),
      postalCode: z
        .string()
        .trim()
        .regex(/^(\d{5})?$/, "Kode pos 5 angka.")
        .nullish()
        .transform((v) => (v ? v : null)),
    })
    .nullable()
    .default(null),
  note: optionalText(500),
  /** The total the buyer saw; a different server total returns 409 with a fresh quote. */
  expectedTotal: rupiah,
  /** Honeypot: real browsers leave it empty. */
  website: z.string().max(0).optional(),
});

export type CartInput = z.infer<typeof cartSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const commerceSettingsSchema = z.object({
  checkoutEnabled: z.boolean(),
  whatsappEnabled: z.boolean(),
  onlineProvider: z.enum(["MIDTRANS", "XENDIT"]).nullable(),
  whatsappHoldHours: z.number().int().min(1, "Minimal 1 jam.").max(168, "Maksimal 168 jam (7 hari)."),
  paymentWindowMinutes: z.number().int().min(15, "Minimal 15 menit.").max(1440, "Maksimal 1440 menit."),
  checkoutNote: optionalText(500),
});
export type CommerceSettingsInput = z.infer<typeof commerceSettingsSchema>;

export const shippingMethodSchema = z
  .object({
    name: requiredText(80),
    kind: z.enum(["PICKUP", "DELIVERY"]),
    /** null = fee confirmed by the seller later (WhatsApp orders only). */
    fee: rupiah.nullable(),
    description: optionalText(300),
    areas: z
      .array(z.string().trim().toLowerCase().min(1).max(80))
      .max(100)
      .default([])
      .transform((a) => [...new Set(a)]),
    position: z.number().int().min(0).max(1000).default(0),
    isActive: z.boolean().default(true),
  })
  .refine((m) => m.kind !== "PICKUP" || m.fee === 0 || m.fee === null, { message: "Ambil sendiri selalu gratis.", path: ["fee"] })
  .transform((m) => (m.kind === "PICKUP" ? { ...m, fee: 0, areas: [] } : m));
export type ShippingMethodInput = z.infer<typeof shippingMethodSchema>;

export const paymentCredentialSchema = z.discriminatedUnion("provider", [
  z.object({
    provider: z.literal("MIDTRANS"),
    mode: z.enum(["SANDBOX", "PRODUCTION"]),
    secrets: z.object({ serverKey: requiredText(200, "Server key wajib diisi.") }),
  }),
  z.object({
    provider: z.literal("XENDIT"),
    mode: z.enum(["SANDBOX", "PRODUCTION"]),
    secrets: z.object({
      secretKey: requiredText(200, "Secret key wajib diisi."),
      callbackToken: requiredText(200, "Token verifikasi callback wajib diisi."),
    }),
  }),
]);
export type PaymentCredentialInput = z.infer<typeof paymentCredentialSchema>;

export const shipOrderSchema = z.object({ courier: requiredText(60, "Kurir wajib diisi."), trackingNumber: optionalText(80) });
export const cancelOrderSchema = z.object({ reason: requiredText(300, "Alasan wajib diisi."), restock: z.boolean().default(true) });
export const setShippingFeeSchema = z.object({ fee: rupiah });
export const orderListQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  q: z.string().trim().max(100).catch(""),
  status: z.enum(["PENDING", "CONFIRMED", "SHIPPED", "COMPLETED", "CANCELLED", "EXPIRED"]).optional().catch(undefined),
  attention: z.enum(["1"]).optional().catch(undefined),
});

export const clearAttentionSchema = z.object({ note: requiredText(300, "Catatan wajib diisi.") });

export type ShipOrderInput = z.infer<typeof shipOrderSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;
export type OrderListQuery = z.infer<typeof orderListQuery>;
