import type { OrderChannel, OrderStatus, PaymentProvider, PaymentStatus, ShippingMethodKind } from "@/generated/prisma/client";

/** Isomorphic labels (dashboard + storefront). */

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Menunggu",
  CONFIRMED: "Dikonfirmasi",
  SHIPPED: "Dikirim",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  EXPIRED: "Kedaluwarsa",
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  UNPAID: "Belum dibayar",
  PENDING: "Menunggu pembayaran",
  PAID: "Lunas",
  REFUNDED: "Dana dikembalikan",
};

export const CHANNEL_LABEL: Record<OrderChannel, string> = {
  WHATSAPP: "WhatsApp",
  ONLINE: "Bayar online",
};

export const SHIPPING_KIND_LABEL: Record<ShippingMethodKind, string> = {
  PICKUP: "Ambil sendiri",
  DELIVERY: "Diantar / dikirim",
};

export const PROVIDER_LABEL: Record<PaymentProvider, string> = {
  MIDTRANS: "Midtrans",
  XENDIT: "Xendit",
};
