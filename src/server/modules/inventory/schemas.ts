import { z } from "zod";
import { optionalEmail, optionalText, quantity, requiredText, rupiah, uuid } from "@/server/modules/shared/schemas";

export const warehouseInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, "Kode wajib diisi.")
    .max(20)
    .regex(/^[A-Z0-9-]+$/, "Kode hanya huruf, angka, dan tanda hubung."),
  name: requiredText(80, "Nama gudang wajib diisi."),
  addressLine: optionalText(300),
  city: optionalText(100),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const adjustmentSchema = z.object({
  warehouseId: uuid,
  variantId: uuid,
  quantity: quantity.refine((q) => q !== 0, "Jumlah perubahan tidak boleh 0."),
  reason: requiredText(200, "Alasan penyesuaian wajib diisi."),
});

const lines = z
  .array(z.object({ variantId: uuid, quantity: quantity.min(1, "Minimal 1.") }))
  .min(1, "Tambahkan minimal satu produk.")
  .max(200)
  .refine((l) => new Set(l.map((x) => x.variantId)).size === l.length, "Produk yang sama dipilih dua kali.");

export const transferSchema = z
  .object({ fromWarehouseId: uuid, toWarehouseId: uuid, note: optionalText(300), lines })
  .refine((t) => t.fromWarehouseId !== t.toWarehouseId, { message: "Gudang asal dan tujuan harus berbeda.", path: ["toWarehouseId"] });

export const startCountSchema = z.object({
  warehouseId: uuid,
  note: optionalText(300),
  /** Omit to count every stock-tracked variant. */
  variantIds: z.array(uuid).max(2000).optional(),
});

export const countLinesSchema = z.object({
  lines: z
    .array(z.object({ variantId: uuid, countedQuantity: quantity.min(0).nullable() }))
    .max(2000),
});

export const supplierInputSchema = z.object({
  name: requiredText(120, "Nama pemasok wajib diisi."),
  contactName: optionalText(100),
  phone: optionalText(30),
  email: optionalEmail,
  address: optionalText(300),
  notes: optionalText(1000),
  isActive: z.boolean().default(true),
});

export const purchaseOrderInputSchema = z.object({
  supplierId: uuid,
  warehouseId: uuid,
  expectedAt: z.iso
    .date()
    .nullish()
    .transform((v) => v ?? null),
  note: optionalText(500),
  lines: z
    .array(z.object({ variantId: uuid, quantityOrdered: quantity.min(1, "Minimal 1."), unitCost: rupiah }))
    .min(1, "Tambahkan minimal satu produk.")
    .max(200)
    .refine((l) => new Set(l.map((x) => x.variantId)).size === l.length, "Produk yang sama dipilih dua kali."),
});

export const receiveSchema = z.object({
  lines: z
    .array(z.object({ lineId: uuid, quantity: quantity.min(1) }))
    .min(1, "Isi jumlah yang diterima."),
});

export const stockListQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  q: z.string().trim().max(100).catch(""),
  warehouseId: uuid.optional().catch(undefined),
});

export const movementListQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  warehouseId: uuid.optional().catch(undefined),
  variantId: uuid.optional().catch(undefined),
});

export type WarehouseInput = z.infer<typeof warehouseInputSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;
export type TransferInput = z.infer<typeof transferSchema>;
export type StartCountInput = z.infer<typeof startCountSchema>;
export type CountLinesInput = z.infer<typeof countLinesSchema>;
export type SupplierInput = z.infer<typeof supplierInputSchema>;
export type PurchaseOrderInput = z.infer<typeof purchaseOrderInputSchema>;
export type ReceiveInput = z.infer<typeof receiveSchema>;
