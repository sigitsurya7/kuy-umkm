import type { ProductStatus, ProductType } from "@/generated/prisma/enums";

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  DRAFT: "Draf",
  PUBLISHED: "Tampil",
  ARCHIVED: "Diarsipkan",
};

export const PRODUCT_TYPE_LABEL: Record<ProductType, string> = {
  PHYSICAL: "Barang",
  SERVICE: "Jasa",
  DIGITAL: "Produk digital",
};
