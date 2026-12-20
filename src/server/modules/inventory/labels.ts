// Display labels for inventory enums. Isomorphic: used by services (error
// messages) and by dashboard pages and client components.
import type { PurchaseOrderStatus, StockCountStatus, StockMovementKind } from "@/generated/prisma/enums";

export const PO_STATUS_LABEL: Record<PurchaseOrderStatus, string> = {
  DRAFT: "Draf",
  ORDERED: "Dipesan",
  PARTIALLY_RECEIVED: "Diterima sebagian",
  RECEIVED: "Diterima",
  CANCELLED: "Dibatalkan",
};

export const COUNT_STATUS_LABEL: Record<StockCountStatus, string> = {
  DRAFT: "Sedang dihitung",
  POSTED: "Diposting",
  CANCELLED: "Dibatalkan",
};

export const MOVEMENT_KIND_LABEL: Record<StockMovementKind, string> = {
  RECEIPT: "Penerimaan",
  ADJUSTMENT: "Penyesuaian",
  TRANSFER_OUT: "Transfer keluar",
  TRANSFER_IN: "Transfer masuk",
  SALE: "Penjualan",
  RETURN: "Retur",
  COUNT: "Stok opname",
};
