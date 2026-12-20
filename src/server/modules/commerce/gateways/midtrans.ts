import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { safeEqual } from "@/server/security/secrets";
import { InvalidNotificationError, type CreatePaymentInput, type FetchLike, type GatewayConfig, type NotificationStatus, type PaymentGateway } from "./types";

/**
 * Midtrans Snap (redirect checkout).
 *  - Create: POST {base}/snap/v1/transactions, Basic auth "<server key>:",
 *    response { token, redirect_url }. `X-Override-Notification` points the
 *    notification for this transaction at our tenant-specific webhook.
 *  - Notification: signature_key = SHA512(order_id + status_code +
 *    gross_amount + server_key), using the strings exactly as received.
 * Secrets: { serverKey }.
 */

const SNAP_BASE = { SANDBOX: "https://app.sandbox.midtrans.com", PRODUCTION: "https://app.midtrans.com" } as const;

const notificationSchema = z.object({
  order_id: z.string().min(1),
  status_code: z.string().min(1),
  gross_amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  signature_key: z.string().min(1),
  transaction_status: z.string().min(1),
  transaction_id: z.string().min(1),
  fraud_status: z.string().optional(),
});

const createResponse = z.object({ token: z.string(), redirect_url: z.url() });

/** Snap item names are limited to 50 characters. */
const itemName = (s: string) => (s.length > 50 ? `${s.slice(0, 49)}…` : s);

export function mapMidtransStatus(transactionStatus: string, fraudStatus: string | undefined): NotificationStatus {
  switch (transactionStatus) {
    case "settlement":
      return "PAID";
    case "capture":
      // Card payments: "challenge" needs manual review in the Midtrans dashboard; not paid yet.
      return fraudStatus === undefined || fraudStatus === "accept" ? "PAID" : "PENDING";
    case "pending":
      return "PENDING";
    case "deny":
    case "cancel":
    case "failure":
      return "FAILED";
    case "expire":
      return "EXPIRED";
    default:
      // refund, partial_refund, chargeback, authorize: recorded, not acted on.
      return "IGNORED";
  }
}

export function midtransSignature(orderId: string, statusCode: string, grossAmount: string, serverKey: string) {
  return createHash("sha512").update(orderId + statusCode + grossAmount + serverKey).digest("hex");
}

export function midtransGateway(config: GatewayConfig): PaymentGateway {
  const serverKey = config.secrets.serverKey;
  if (!serverKey) throw new Error("Midtrans server key missing");
  const doFetch: FetchLike = config.fetch ?? fetch;

  return {
    provider: "MIDTRANS",

    async createPayment(input: CreatePaymentInput) {
      const body = {
        transaction_details: { order_id: input.paymentId, gross_amount: input.amount },
        item_details: input.items.map((i) => ({ id: i.id.slice(0, 50), name: itemName(i.name), price: i.price, quantity: i.quantity })),
        customer_details: { first_name: input.customer.name.slice(0, 255), phone: `+${input.customer.phone}`, ...(input.customer.email && { email: input.customer.email }) },
        expiry: { unit: "minutes", duration: input.expiresInMinutes },
        callbacks: { finish: input.returnUrl },
      };
      const res = await doFetch(`${SNAP_BASE[config.mode]}/snap/v1/transactions`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
          "x-override-notification": input.notificationUrl,
        },
        body: JSON.stringify(body),
      });
      const json: unknown = await res.json().catch(() => null);
      const parsed = createResponse.safeParse(json);
      if (!res.ok || !parsed.success) throw new Error(`Midtrans create failed (HTTP ${res.status})`);
      // Midtrans assigns transaction_id only once the buyer picks a method; it arrives with notifications.
      return { redirectUrl: parsed.data.redirect_url, providerReference: null };
    },

    verifyNotification(body: unknown) {
      const parsed = notificationSchema.safeParse(body);
      if (!parsed.success) throw new InvalidNotificationError("Malformed Midtrans notification");
      const n = parsed.data;
      if (!safeEqual(n.signature_key, midtransSignature(n.order_id, n.status_code, n.gross_amount, serverKey))) {
        throw new InvalidNotificationError("Invalid Midtrans signature");
      }
      return {
        eventKey: `${n.transaction_id}:${n.transaction_status}:${n.fraud_status ?? ""}`,
        paymentId: n.order_id,
        providerReference: n.transaction_id,
        status: mapMidtransStatus(n.transaction_status, n.fraud_status),
        amount: Math.round(Number(n.gross_amount)),
        providerStatus: n.transaction_status,
      };
    },
  };
}
