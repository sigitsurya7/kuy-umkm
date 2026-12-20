import type { NextRequest } from "next/server";
import { receivePaymentWebhook } from "@/server/http/webhook";

export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/webhooks/xendit/[tenantId]">) {
  return receivePaymentWebhook(req, "XENDIT", (await params).tenantId);
}
