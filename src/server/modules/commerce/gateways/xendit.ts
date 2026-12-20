import "server-only";
import { z } from "zod";
import { safeEqual } from "@/server/security/secrets";
import { InvalidNotificationError, type CreatePaymentInput, type FetchLike, type GatewayConfig, type NotificationStatus, type PaymentGateway } from "./types";

/**
 * Xendit Invoice (hosted payment page).
 *  - Create: POST https://api.xendit.co/v2/invoices, Basic auth
 *    "<secret key>:", response { id, invoice_url }. Test vs live mode is
 *    decided by the key itself.
 *  - Callback: authenticated by the `x-callback-token` header, which must
 *    equal the account's verification token. The callback URL is configured
 *    by the seller in the Xendit dashboard (shown on our settings page).
 * Secrets: { secretKey, callbackToken }.
 */

const API = "https://api.xendit.co";

const callbackSchema = z.object({
  id: z.string().min(1),
  external_id: z.string().min(1),
  status: z.string().min(1),
  amount: z.number().nonnegative(),
  paid_amount: z.number().nonnegative().optional(),
});

const createResponse = z.object({ id: z.string(), invoice_url: z.url() });

export function mapXenditStatus(status: string): NotificationStatus {
  switch (status) {
    case "PAID":
    case "SETTLED":
      return "PAID";
    case "EXPIRED":
      return "EXPIRED";
    case "PENDING":
      return "PENDING";
    default:
      return "IGNORED";
  }
}

export function xenditGateway(config: GatewayConfig): PaymentGateway {
  const { secretKey, callbackToken } = config.secrets;
  if (!secretKey || !callbackToken) throw new Error("Xendit credentials missing");
  const doFetch: FetchLike = config.fetch ?? fetch;

  return {
    provider: "XENDIT",

    async createPayment(input: CreatePaymentInput) {
      const body = {
        external_id: input.paymentId,
        amount: input.amount,
        currency: "IDR",
        description: input.description,
        invoice_duration: input.expiresInMinutes * 60,
        success_redirect_url: input.returnUrl,
        failure_redirect_url: input.returnUrl,
        customer: { given_names: input.customer.name, mobile_number: `+${input.customer.phone}`, ...(input.customer.email && { email: input.customer.email }) },
        items: input.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price })),
      };
      const res = await doFetch(`${API}/v2/invoices`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
        },
        body: JSON.stringify(body),
      });
      const json: unknown = await res.json().catch(() => null);
      const parsed = createResponse.safeParse(json);
      if (!res.ok || !parsed.success) throw new Error(`Xendit create failed (HTTP ${res.status})`);
      return { redirectUrl: parsed.data.invoice_url, providerReference: parsed.data.id };
    },

    verifyNotification(body: unknown, headers: Headers) {
      const token = headers.get("x-callback-token") ?? "";
      if (!safeEqual(token, callbackToken)) throw new InvalidNotificationError("Invalid Xendit callback token");
      const parsed = callbackSchema.safeParse(body);
      if (!parsed.success) throw new InvalidNotificationError("Malformed Xendit callback");
      const n = parsed.data;
      return {
        eventKey: `${n.id}:${n.status}`,
        paymentId: n.external_id,
        providerReference: n.id,
        status: mapXenditStatus(n.status),
        amount: Math.round(n.paid_amount ?? n.amount),
        providerStatus: n.status,
      };
    },
  };
}
