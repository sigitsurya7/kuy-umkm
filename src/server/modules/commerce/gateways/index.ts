import "server-only";
import type { PaymentProvider } from "@/generated/prisma/client";
import { midtransGateway } from "./midtrans";
import type { GatewayConfig, PaymentGateway } from "./types";
import { xenditGateway } from "./xendit";

/** Secret fields each provider needs; the settings form and validation use this. */
export const PROVIDER_SECRETS: Record<PaymentProvider, readonly string[]> = {
  MIDTRANS: ["serverKey"],
  XENDIT: ["secretKey", "callbackToken"],
};

/** Tests replace this to inject a fake HTTP client; production uses the real one. */
let overrideFetch: GatewayConfig["fetch"];
export function setGatewayFetchForTests(f: GatewayConfig["fetch"]) {
  overrideFetch = f;
}

export function gatewayFor(provider: PaymentProvider, config: GatewayConfig): PaymentGateway {
  const withFetch = { ...config, fetch: config.fetch ?? overrideFetch };
  switch (provider) {
    case "MIDTRANS":
      return midtransGateway(withFetch);
    case "XENDIT":
      return xenditGateway(withFetch);
  }
}
