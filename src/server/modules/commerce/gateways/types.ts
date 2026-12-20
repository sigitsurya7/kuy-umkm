import type { PaymentMode, PaymentProvider } from "@/generated/prisma/client";

/**
 * Payment gateway adapter contract. Adapters are stateless; they receive the
 * tenant's decrypted credentials per call and never touch the database.
 * A browser redirect back from the provider is never treated as proof of
 * payment — only a verified notification (verifyNotification) is.
 */

export type GatewayItem = { id: string; name: string; price: number; quantity: number };

export type CreatePaymentInput = {
  /** Our payment id; sent as the provider's order/external id. */
  paymentId: string;
  amount: number;
  items: GatewayItem[];
  customer: { name: string; phone: string; email: string | null };
  description: string;
  expiresInMinutes: number;
  /** Buyer's order status page. */
  returnUrl: string;
  /** Our webhook URL for this tenant and provider. */
  notificationUrl: string;
};

export type CreatedPayment = { redirectUrl: string; providerReference: string | null };

export type NotificationStatus = "PAID" | "PENDING" | "FAILED" | "EXPIRED" | "IGNORED";

export type VerifiedNotification = {
  /** Unique per (provider, transaction, status) — duplicate deliveries share it. */
  eventKey: string;
  /** Our payment id as echoed by the provider. */
  paymentId: string;
  providerReference: string | null;
  status: NotificationStatus;
  /** Whole rupiah. */
  amount: number;
  providerStatus: string;
};

export class InvalidNotificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidNotificationError";
  }
}

export type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface PaymentGateway {
  readonly provider: PaymentProvider;
  createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;
  /** Throws InvalidNotificationError when the signature/token or shape is wrong. */
  verifyNotification(body: unknown, headers: Headers): VerifiedNotification;
}

export type GatewayConfig = { mode: PaymentMode; secrets: Record<string, string>; fetch?: FetchLike };
