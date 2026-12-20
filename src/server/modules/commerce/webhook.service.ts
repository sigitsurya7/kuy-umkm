import "server-only";
import type { PaymentProvider, Prisma } from "@/generated/prisma/client";
import { isUniqueViolation } from "@/server/db/errors";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import { InvalidNotificationError, type VerifiedNotification } from "./gateways/types";
import { addEvent, commitOrderStock, lockOrder } from "./order-flow";
import { loadGateway } from "./settings.service";

/**
 * Provider notifications. The tenant comes from the webhook URL; the
 * notification is verified with *that tenant's* credentials, so one tenant's
 * key can never move another tenant's order.
 *
 * Idempotency: the (provider, event_key) row is inserted in the same
 * transaction as the state change. A duplicate delivery hits the unique
 * index and is acknowledged without doing anything; a failed processing
 * attempt rolls back the row, so the provider's retry is processed.
 */

export type WebhookOutcome =
  | "processed"
  | "duplicate"
  | "ignored"
  | "unknown_payment"
  | "amount_mismatch";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handlePaymentNotification(provider: PaymentProvider, tenantId: string, body: unknown, headers: Headers): Promise<WebhookOutcome> {
  if (!UUID.test(tenantId)) throw new AppError("NOT_FOUND", "Tidak ditemukan.");

  const verified = await withTenant(tenantId, async (tx) => {
    const loaded = await loadGateway(tx, tenantId, provider);
    if (!loaded) return null;
    try {
      return loaded.gateway.verifyNotification(body, headers);
    } catch (e) {
      if (e instanceof InvalidNotificationError) return e;
      throw e;
    }
  });
  if (!verified) throw new AppError("NOT_FOUND", "Tidak ditemukan.");
  if (verified instanceof InvalidNotificationError) {
    log.warn("webhook_rejected", { provider, tenantId, reason: verified.message });
    throw new AppError("UNAUTHENTICATED", "Notifikasi tidak valid.");
  }

  try {
    return await withTenant(tenantId, (tx) => applyNotification(tx, provider, tenantId, verified, body));
  } catch (e) {
    // Two deliveries of the same event racing: the loser hits the unique index.
    if (isUniqueViolation(e)) return "duplicate";
    throw e;
  }
}

async function recordEvent(tx: TenantTx, provider: PaymentProvider, tenantId: string, n: VerifiedNotification, paymentId: string | null, outcome: WebhookOutcome, body: unknown) {
  await tx.paymentWebhookEvent.create({
    data: { tenantId, provider, eventKey: n.eventKey, paymentId, outcome, payload: toJson(body) },
  });
}

function toJson(body: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(body ?? {}));
}

async function applyNotification(tx: TenantTx, provider: PaymentProvider, tenantId: string, n: VerifiedNotification, body: unknown): Promise<WebhookOutcome> {
  const seen = await tx.paymentWebhookEvent.findUnique({ where: { tenantId_provider_eventKey: { tenantId, provider, eventKey: n.eventKey } }, select: { id: true } });
  if (seen) return "duplicate";

  const payment = UUID.test(n.paymentId) ? await tx.payment.findFirst({ where: { id: n.paymentId, tenantId, provider } }) : null;
  if (!payment) {
    await recordEvent(tx, provider, tenantId, n, null, "unknown_payment", body);
    return "unknown_payment";
  }

  const order = await lockOrder(tx, tenantId, payment.orderId);
  if (!order) throw new Error("payment without order");
  const system = { type: "SYSTEM" as const, userId: null };

  if (n.status === "IGNORED" || n.status === "PENDING") {
    if (n.providerReference && !payment.providerReference) {
      await tx.payment.update({ where: { id: payment.id }, data: { providerReference: n.providerReference, providerStatus: n.providerStatus } });
    }
    await recordEvent(tx, provider, tenantId, n, payment.id, "ignored", body);
    return "ignored";
  }

  if (n.status === "FAILED" || n.status === "EXPIRED") {
    // Never downgrade a paid attempt (out-of-order delivery).
    if (payment.status === "PENDING") {
      await tx.payment.update({ where: { id: payment.id }, data: { status: n.status, providerStatus: n.providerStatus, providerReference: payment.providerReference ?? n.providerReference } });
      await addEvent(tx, order, system, "payment.failed", n.status === "EXPIRED" ? "Batas waktu pembayaran habis." : "Pembayaran gagal atau dibatalkan.", { provider, providerStatus: n.providerStatus });
      if (order.status === "PENDING" && order.paymentStatus === "PENDING") await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "UNPAID" } });
    }
    await recordEvent(tx, provider, tenantId, n, payment.id, "processed", body);
    return "processed";
  }

  // ── PAID ──
  if (payment.status === "PAID") {
    await recordEvent(tx, provider, tenantId, n, payment.id, "ignored", body);
    return "ignored";
  }
  if (n.amount !== payment.amount) {
    await tx.order.update({ where: { id: order.id }, data: { needsAttention: true } });
    await addEvent(tx, order, system, "payment.amount_mismatch", "Jumlah pembayaran dari penyedia tidak sama dengan tagihan; periksa di dasbor penyedia.", { expected: payment.amount, received: n.amount });
    await recordEvent(tx, provider, tenantId, n, payment.id, "amount_mismatch", body);
    return "amount_mismatch";
  }

  const now = new Date();
  await tx.payment.update({ where: { id: payment.id }, data: { status: "PAID", paidAt: now, providerStatus: n.providerStatus, providerReference: payment.providerReference ?? n.providerReference } });
  await addEvent(tx, order, system, "payment.paid", "Pembayaran diterima.", { provider, amount: n.amount });

  if (order.status === "PENDING" && (await tryCommit(tx, tenantId, order.id))) {
    await tx.order.update({ where: { id: order.id }, data: { status: "CONFIRMED", paymentStatus: "PAID", confirmedAt: now, expiresAt: null } });
    await addEvent(tx, order, system, "order.confirmed", "Pesanan dikonfirmasi otomatis setelah pembayaran.");
  } else if (order.status === "PENDING") {
    // Only possible if the hold lapsed and stock was sold meanwhile; never leave the provider retrying.
    await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "PAID", needsAttention: true } });
    await addEvent(tx, order, system, "payment.late", "Pembayaran diterima tetapi stok tidak cukup. Hubungi pembeli atau kembalikan dana.");
  } else if (order.status === "EXPIRED") {
    // Paid after the deadline: fulfil if the stock is still there, otherwise the seller must refund.
    const committed = await tryCommit(tx, tenantId, order.id);
    if (committed) {
      await tx.order.update({ where: { id: order.id }, data: { status: "CONFIRMED", paymentStatus: "PAID", confirmedAt: now, needsAttention: true } });
      await addEvent(tx, order, system, "order.confirmed", "Dibayar setelah batas waktu; stok masih tersedia sehingga pesanan dikonfirmasi. Mohon periksa.");
    } else {
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "PAID", needsAttention: true } });
      await addEvent(tx, order, system, "payment.late", "Dibayar setelah pesanan kedaluwarsa dan stok tidak cukup. Kembalikan dana pembeli.");
    }
  } else {
    // Cancelled by the seller, or a second payment for an order already paid.
    await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "PAID", needsAttention: true } });
    await addEvent(tx, order, system, "payment.unexpected", "Pembayaran diterima untuk pesanan yang sudah dibatalkan atau sudah lunas. Periksa dan kembalikan dana bila perlu.");
  }
  await recordEvent(tx, provider, tenantId, n, payment.id, "processed", body);
  return "processed";
}

/** commitOrderStock throws before writing anything when stock is short. */
async function tryCommit(tx: TenantTx, tenantId: string, orderId: string): Promise<boolean> {
  try {
    await commitOrderStock(tx, { tenantId, userId: null }, orderId);
    return true;
  } catch (e) {
    if (e instanceof AppError && e.code === "INSUFFICIENT_STOCK") return false;
    throw e;
  }
}
