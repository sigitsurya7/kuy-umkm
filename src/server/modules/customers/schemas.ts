import { z } from "zod";
import { optionalEmail, optionalPhone, optionalText, requiredText } from "@/server/modules/shared/schemas";

export const customerInputSchema = z.object({
  name: requiredText(120, "Nama pelanggan wajib diisi."),
  phone: optionalPhone,
  email: optionalEmail,
  addressLine: optionalText(300),
  city: optionalText(100),
  province: optionalText(100),
  postalCode: z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v : null))
    .pipe(z.string().regex(/^[0-9]{5}$/, "Kode pos terdiri dari 5 angka.").nullable()),
  notes: optionalText(1000),
});

export type CustomerInput = z.infer<typeof customerInputSchema>;
