import { z } from "zod";

// Shared by API route validation and the dashboard forms.

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Format email tidak valid.").max(254));

export const passwordSchema = z
  .string()
  .min(10, "Kata sandi minimal 10 karakter.")
  .max(128, "Kata sandi maksimal 128 karakter.");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(100),
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  // Do not apply length rules on login; just bound the input.
  password: z.string().min(1, "Kata sandi wajib diisi.").max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
