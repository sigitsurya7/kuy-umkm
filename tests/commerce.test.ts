import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { disconnectDb, systemDb } from "@/server/db/clients";
import { withTenant } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { createProduct, deleteProduct, getProduct } from "@/server/modules/catalog/product.service";
import { productInputSchema } from "@/server/modules/catalog/schemas";
import { getOrderByToken, placeOrder, quoteCart, retryPayment } from "@/server/modules/commerce/checkout.service";
import { expireDueOrders } from "@/server/modules/commerce/expiry";
import { setGatewayFetchForTests } from "@/server/modules/commerce/gateways";
import { midtransSignature } from "@/server/modules/commerce/gateways/midtrans";
import type { FetchLike } from "@/server/modules/commerce/gateways/types";
import {
  cancelOrder,
  clearOrderAttention,
  completeOrder,
  confirmOrder,
  getOrder,
  listOrders,
  markOrderPaid,
  markOrderRefunded,
  setShippingFee,
  shipOrder,
} from "@/server/modules/commerce/order.service";
import { checkoutSchema, shippingMethodSchema, type CheckoutInput } from "@/server/modules/commerce/schemas";
import {
  createShippingMethod,
  getCommerceSettings,
  savePaymentCredential,
  updateCommerceSettings,
  webhookUrl,
} from "@/server/modules/commerce/settings.service";
import { handlePaymentNotification } from "@/server/modules/commerce/webhook.service";
import { adjustStock } from "@/server/modules/inventory/stock.service";
import { createWarehouse } from "@/server/modules/inventory/warehouse.service";
import { addMember } from "@/server/modules/tenancy/member.service";
import { contextFor, createTenantWithOwner, createUser, meta } from "./support/fixtures";

type Tenant = Awaited<ReturnType<typeof createTenantWithOwner>>;
type Shop = Tenant & { warehouseId: string; variantId: string; productId: string; pickupId: string; deliveryId: string; quoteLaterId: string };

const SERVER_KEY = "SB-Mid-server-TEST-0123456789abcdef";
const WA = "6281234567890";

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (e: unknown) => e,
  );
}

async function expectAppError(promise: Promise<unknown>, code: AppError["code"]) {
  const error = await caught(promise);
  expect(error).toBeInstanceOf(AppError);
  if (error instanceof AppError) expect(error.code).toBe(code);
  return error;
}

const settings = (overrides: Partial<Parameters<typeof updateCommerceSettings>[1]> = {}) => ({
  checkoutEnabled: true,
  whatsappEnabled: true,
  onlineProvider: null,
  whatsappHoldHours: 24,
  paymentWindowMinutes: 60,
  checkoutNote: null,
  ...overrides,
});

/** A tenant with a default warehouse, one tracked product (price 10.000) with `stock` units, WhatsApp checkout and three shipping methods. */
async function shop(label: string, stock = 20): Promise<Shop> {
  const t = await createTenantWithOwner(label);
  const warehouseId = (await createWarehouse(t.ctx, { code: "UTAMA", name: "Gudang Utama", addressLine: null, city: null, isDefault: true, isActive: true }, meta)).id;
  const productId = (
    await createProduct(
      t.ctx,
      productInputSchema.parse({ type: "PHYSICAL", status: "PUBLISHED", name: "Kopi Bubuk", trackInventory: true, variants: [{ title: "250 g", sku: "KB-250", price: 10000 }] }),
      meta,
    )
  ).id;
  const variantId = (await getProduct(t.ctx, productId)).variants[0].id;
  if (stock) await adjustStock(t.ctx, { warehouseId, variantId, quantity: stock, reason: "Stok awal" }, meta);
  await systemDb().businessProfile.update({ where: { tenantId: t.tenant.id }, data: { whatsappNumber: WA } });
  await updateCommerceSettings(t.ctx, settings(), meta);
  const method = (input: Record<string, unknown>) => createShippingMethod(t.ctx, shippingMethodSchema.parse(input), meta);
  const pickupId = (await method({ name: "Ambil di toko", kind: "PICKUP", fee: 0 })).id;
  const deliveryId = (await method({ name: "Kurir toko", kind: "DELIVERY", fee: 15000, areas: ["bandung"] })).id;
  const quoteLaterId = (await method({ name: "Ekspedisi", kind: "DELIVERY", fee: null })).id;
  return { ...t, warehouseId, variantId, productId, pickupId, deliveryId, quoteLaterId };
}

function checkout(s: Shop, overrides: Partial<Record<keyof CheckoutInput, unknown>> = {}): CheckoutInput {
  return checkoutSchema.parse({
    lines: [{ variantId: s.variantId, quantity: 2 }],
    channel: "WHATSAPP",
    customer: { name: "Budi Pembeli", phone: "0812-9999-0001", email: "" },
    shippingMethodId: s.pickupId,
    address: null,
    note: "",
    expectedTotal: 20000,
    ...overrides,
  });
}

async function balance(s: Shop) {
  const b = await withTenant(s.tenant.id, (tx) =>
    tx.inventoryBalance.findUnique({ where: { tenantId_warehouseId_variantId: { tenantId: s.tenant.id, warehouseId: s.warehouseId, variantId: s.variantId } } }),
  );
  return { onHand: b?.onHand ?? 0, reserved: b?.reserved ?? 0 };
}

async function orderRow(s: Shop, number: string) {
  return systemDb().order.findUniqueOrThrow({ where: { tenantId_number: { tenantId: s.tenant.id, number } } });
}

const tokenOf = (statusUrl: string) => statusUrl.split("/pesanan/")[1];

async function movements(s: Shop, orderId: string) {
  return systemDb().stockMovement.findMany({ where: { tenantId: s.tenant.id, referenceType: "order", referenceId: orderId }, orderBy: { createdAt: "asc" } });
}

afterAll(disconnectDb);

describe("checkout pricing and WhatsApp orders", () => {
  let s: Shop;
  beforeAll(async () => {
    s = await shop("kopi");
  });

  it("re-prices the cart from the database and lists unavailable variants", async () => {
    const ghost = "0190a000-0000-7000-8000-000000000000";
    const q = await quoteCart(s.tenant.id, { lines: [{ variantId: s.variantId, quantity: 3 }, { variantId: ghost, quantity: 1 }] });
    expect(q.lines).toHaveLength(1);
    expect(q.lines[0]).toMatchObject({ productName: "Kopi Bubuk", unitPrice: 10000, quantity: 3, lineTotal: 30000, available: 20 });
    expect(q.unavailable).toEqual([ghost]);
    expect(q.subtotal).toBe(30000);
    expect(q.channels).toEqual({ whatsapp: true, online: false });
    // internal fields stay on the server
    expect(Object.keys(q.lines[0])).not.toContain("sku");
    expect(Object.keys(q.lines[0])).not.toContain("tracksInventory");
  });

  it("rejects a total the buyer did not see (PRICE_CHANGED) without writing anything", async () => {
    const before = await systemDb().order.count({ where: { tenantId: s.tenant.id } });
    const e = await expectAppError(placeOrder(s.tenant.id, checkout(s, { expectedTotal: 19000 })), "CONFLICT");
    expect(e instanceof AppError && e.details?.reason).toBe("PRICE_CHANGED");
    expect(await systemDb().order.count({ where: { tenantId: s.tenant.id } })).toBe(before);
    expect(await balance(s)).toEqual({ onHand: 20, reserved: 0 });
  });

  it("rejects the honeypot, unknown variants and delivery outside the served area", async () => {
    expect(() => checkout(s, { website: "http://spam.example" })).toThrow();
    await expectAppError(placeOrder(s.tenant.id, { ...checkout(s), website: "x" }), "VALIDATION_FAILED");
    const e = await expectAppError(placeOrder(s.tenant.id, checkout(s, { lines: [{ variantId: "0190a000-0000-7000-8000-000000000001", quantity: 1 }] })), "CONFLICT");
    expect(e instanceof AppError && e.details?.reason).toBe("UNAVAILABLE");
    await expectAppError(
      placeOrder(s.tenant.id, checkout(s, { shippingMethodId: s.deliveryId, address: { line: "Jl. Mawar 1", city: "Jakarta", province: "", postalCode: "" }, expectedTotal: 35000 })),
      "VALIDATION_FAILED",
    );
  });

  it("places a WhatsApp order: stock is held, the message and status page are correct", async () => {
    const placed = await placeOrder(
      s.tenant.id,
      checkout(s, { shippingMethodId: s.deliveryId, address: { line: "Jl. Mawar 1", city: "Bandung", province: "Jawa Barat", postalCode: "40111" }, expectedTotal: 35000, note: "Pagar hijau" }),
    );
    expect(placed.number).toMatch(/^INV-\d{6}$/);
    expect(placed.paymentUrl).toBeNull();
    const message = decodeURIComponent(new URL(placed.whatsappUrl ?? "").searchParams.get("text") ?? "");
    expect(placed.whatsappUrl?.startsWith(`https://wa.me/${WA}?text=`)).toBe(true);
    expect(message).toContain(placed.number);
    expect(message).toContain("Kopi Bubuk");
    expect(message).toContain("Rp 35.000".replace(" ", "\u00a0"));
    expect(message).toContain(placed.statusUrl);

    expect(await balance(s)).toEqual({ onHand: 20, reserved: 2 });
    const o = await orderRow(s, placed.number);
    expect(o).toMatchObject({ status: "PENDING", channel: "WHATSAPP", subtotal: 20000, shippingFee: 15000, total: 35000, customerPhone: "6281299990001", shippingCity: "Bandung" });
    expect(o.accessTokenHash).not.toContain(tokenOf(placed.statusUrl));

    const view = await getOrderByToken(s.tenant.id, tokenOf(placed.statusUrl));
    expect(view).toMatchObject({ number: placed.number, status: "PENDING", total: 35000 });
    expect(view?.timeline.map((e) => e.message)).toEqual(["Pesanan dibuat lewat WhatsApp."]);
    expect(await getOrderByToken(s.tenant.id, "A".repeat(43))).toBeNull();
  });

  it("runs the seller lifecycle: confirm → paid → shipped → completed, with one SALE per unit held", async () => {
    const placed = await placeOrder(s.tenant.id, checkout(s));
    const o = await orderRow(s, placed.number);
    const before = await balance(s);

    await confirmOrder(s.ctx, o.id, meta);
    expect(await balance(s)).toEqual({ onHand: before.onHand - 2, reserved: before.reserved - 2 });
    expect((await movements(s, o.id)).map((m) => [m.kind, m.quantity])).toEqual([["SALE", -2]]);
    await expectAppError(confirmOrder(s.ctx, o.id, meta), "CONFLICT");

    await markOrderPaid(s.ctx, o.id, meta);
    // pickup orders are completed directly; shipping is for deliveries
    await expectAppError(shipOrder(s.ctx, o.id, { courier: "JNE", trackingNumber: null }, meta), "CONFLICT");
    await completeOrder(s.ctx, o.id, meta);

    const detail = await getOrder(s.ctx, o.id);
    expect(detail).toMatchObject({ status: "COMPLETED", paymentStatus: "PAID" });
    expect(detail.events.map((e) => e.type)).toEqual(["order.placed", "order.confirmed", "payment.recorded", "order.completed"]);
    expect(detail.events[1].actor).toBe(s.owner.name);
    expect("accessTokenHash" in detail).toBe(false);
    const audit = await systemDb().auditLog.findMany({ where: { tenantId: s.tenant.id, entityId: o.id }, select: { action: true } });
    expect(audit.map((a) => a.action).sort()).toEqual(["order.completed", "order.confirmed", "order.marked_paid"]);
  });

  it("requires the seller to set the fee before confirming an order with fee to be quoted", async () => {
    const placed = await placeOrder(
      s.tenant.id,
      checkout(s, { shippingMethodId: s.quoteLaterId, address: { line: "Jl. Melati 2", city: "Surabaya", province: "", postalCode: "" }, expectedTotal: 20000 }),
    );
    expect(decodeURIComponent(placed.whatsappUrl ?? "")).toContain("ongkir mohon dikonfirmasi");
    const o = await orderRow(s, placed.number);
    expect(o).toMatchObject({ shippingFee: null, total: 20000 });
    await expectAppError(confirmOrder(s.ctx, o.id, meta), "CONFLICT");
    await setShippingFee(s.ctx, o.id, 22000, meta);
    expect(await orderRow(s, placed.number)).toMatchObject({ shippingFee: 22000, total: 42000 });
    await confirmOrder(s.ctx, o.id, meta);
    await shipOrder(s.ctx, o.id, { courier: "JNE REG", trackingNumber: "JN123" }, meta);
    const view = await getOrderByToken(s.tenant.id, tokenOf(placed.statusUrl));
    expect(view).toMatchObject({ status: "SHIPPED", courier: "JNE REG", trackingNumber: "JN123", total: 42000 });
    // the fee-quote event is internal and not on the buyer's timeline
    expect(view?.timeline.map((e) => e.message)).toEqual(["Pesanan dibuat lewat WhatsApp.", "Pesanan dikonfirmasi penjual.", "Pesanan dikirim melalui JNE REG (resi JN123)."]);
  });

  it("cancels: pending orders release stock, confirmed orders restock on request, paid ones are flagged for refund", async () => {
    const start = await balance(s);
    const pending = await orderRow(s, (await placeOrder(s.tenant.id, checkout(s))).number);
    await cancelOrder(s.ctx, pending.id, { reason: "Pembeli batal", restock: true }, meta);
    expect(await balance(s)).toEqual(start);

    const confirmed = await orderRow(s, (await placeOrder(s.tenant.id, checkout(s))).number);
    await confirmOrder(s.ctx, confirmed.id, meta);
    await markOrderPaid(s.ctx, confirmed.id, meta);
    expect((await balance(s)).onHand).toBe(start.onHand - 2);
    await cancelOrder(s.ctx, confirmed.id, { reason: "Barang rusak", restock: true }, meta);
    expect(await balance(s)).toEqual(start);
    expect((await movements(s, confirmed.id)).map((m) => [m.kind, m.quantity])).toEqual([
      ["SALE", -2],
      ["RETURN", 2],
    ]);
    const flagged = await getOrder(s.ctx, confirmed.id);
    expect(flagged).toMatchObject({ status: "CANCELLED", needsAttention: true, paymentStatus: "PAID" });
    expect(flagged.actions.markRefunded).toBe(true);
    await markOrderRefunded(s.ctx, confirmed.id, meta);
    expect(await getOrder(s.ctx, confirmed.id)).toMatchObject({ paymentStatus: "REFUNDED", needsAttention: false });
    await expectAppError(cancelOrder(s.ctx, confirmed.id, { reason: "lagi", restock: true }, meta), "CONFLICT");
  });

  it("lists and searches orders", async () => {
    const all = await listOrders(s.ctx, { page: 1, q: "", status: undefined, attention: undefined });
    expect(all.total).toBeGreaterThanOrEqual(5);
    const byPhone = await listOrders(s.ctx, { page: 1, q: "0812-9999-0001", status: undefined, attention: undefined });
    expect(byPhone.total).toBe(all.total);
    expect((await listOrders(s.ctx, { page: 1, q: "", status: "COMPLETED", attention: undefined })).rows.every((r) => r.status === "COMPLETED")).toBe(true);
  });
});

describe("concurrency, expiry, history and isolation", () => {
  it("parallel checkouts cannot oversell (test #4)", async () => {
    const s = await shop("serbu", 15);
    const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => placeOrder(s.tenant.id, checkout(s, { customer: { name: `Pembeli ${i}`, phone: `08129999${String(1000 + i)}`, email: "" } }))));
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(7);
    expect(failed.every((r) => r.reason instanceof AppError && r.reason.code === "INSUFFICIENT_STOCK")).toBe(true);
    expect(await balance(s)).toEqual({ onHand: 15, reserved: 14 });
    // a failed checkout leaves no order behind
    expect(await systemDb().order.count({ where: { tenantId: s.tenant.id } })).toBe(7);
  });

  it("the expiry job expires overdue orders and releases their stock, once (test #6)", async () => {
    const s = await shop("kedaluwarsa", 5);
    const placed = await placeOrder(s.tenant.id, checkout(s));
    const keep = await placeOrder(s.tenant.id, checkout(s, { lines: [{ variantId: s.variantId, quantity: 1 }], expectedTotal: 10000 }));
    const o = await orderRow(s, placed.number);
    await systemDb().order.update({ where: { id: o.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await balance(s)).toEqual({ onHand: 5, reserved: 3 });

    const run = await expireDueOrders();
    expect(run.tenants).toContain(s.tenant.id);
    expect(await orderRow(s, placed.number)).toMatchObject({ status: "EXPIRED", expiresAt: null });
    expect(await orderRow(s, keep.number)).toMatchObject({ status: "PENDING" });
    expect(await balance(s)).toEqual({ onHand: 5, reserved: 1 });
    const view = await getOrderByToken(s.tenant.id, tokenOf(placed.statusUrl));
    expect(view?.timeline.at(-1)?.message).toBe("Pesanan kedaluwarsa karena belum dikonfirmasi penjual.");

    await expireDueOrders();
    expect((await getOrder(s.ctx, o.id)).events.filter((e) => e.type === "order.expired")).toHaveLength(1);
    await expectAppError(confirmOrder(s.ctx, o.id, meta), "CONFLICT");
  });

  it("order history keeps its snapshot after the product is deleted (test #9)", async () => {
    const s = await shop("riwayat");
    const service = (
      await createProduct(
        s.ctx,
        productInputSchema.parse({ type: "PHYSICAL", status: "PUBLISHED", name: "Paket Hampers", trackInventory: false, variants: [{ title: "Besar", sku: "HP-L", price: 125000 }] }),
        meta,
      )
    ).id;
    const variantId = (await getProduct(s.ctx, service)).variants[0].id;
    const placed = await placeOrder(s.tenant.id, checkout(s, { lines: [{ variantId, quantity: 1 }], expectedTotal: 125000 }));
    await deleteProduct(s.ctx, service, meta);

    const o = await orderRow(s, placed.number);
    const detail = await getOrder(s.ctx, o.id);
    expect(detail.items).toEqual([expect.objectContaining({ productName: "Paket Hampers", variantTitle: "Besar", sku: "HP-L", unitPrice: 125000, quantity: 1, lineTotal: 125000 })]);
    expect((await getOrderByToken(s.tenant.id, tokenOf(placed.statusUrl)))?.items[0].name).toBe("Paket Hampers");
    // and the deleted product can no longer be bought
    const q = await quoteCart(s.tenant.id, { lines: [{ variantId, quantity: 1 }] });
    expect(q.unavailable).toEqual([variantId]);
  });

  it("another tenant cannot read or change an order (test #2)", async () => {
    const a = await shop("toko-a");
    const b = await createTenantWithOwner("toko-b");
    const placed = await placeOrder(a.tenant.id, checkout(a));
    const o = await orderRow(a, placed.number);

    await expectAppError(getOrder(b.ctx, o.id), "NOT_FOUND");
    await expectAppError(confirmOrder(b.ctx, o.id, meta), "NOT_FOUND");
    await expectAppError(cancelOrder(b.ctx, o.id, { reason: "x", restock: true }, meta), "NOT_FOUND");
    await expectAppError(setShippingFee(b.ctx, o.id, 1, meta), "NOT_FOUND");
    expect((await listOrders(b.ctx, { page: 1, q: "", status: undefined, attention: undefined })).total).toBe(0);
    // the buyer token only works on its own tenant
    expect(await getOrderByToken(b.tenant.id, tokenOf(placed.statusUrl))).toBeNull();
    // and another tenant's variants cannot be bought from this storefront
    expect((await quoteCart(b.tenant.id, { lines: [{ variantId: a.variantId, quantity: 1 }] })).unavailable).toEqual([a.variantId]);
    expect((await orderRow(a, placed.number)).status).toBe("PENDING");
  });

  it("enforces order permissions for staff", async () => {
    const s = await shop("izin");
    const staff = await createUser("Kasir");
    await addMember(s.ctx, { email: staff.email, role: "STAFF", permissions: ["orders.view"] }, meta);
    const ctx = await contextFor(staff.id, s.tenant.id);
    const o = await orderRow(s, (await placeOrder(s.tenant.id, checkout(s))).number);
    expect((await getOrder(ctx, o.id)).actions).toMatchObject({ confirm: false, cancel: false });
    await expectAppError(confirmOrder(ctx, o.id, meta), "FORBIDDEN");
    await expectAppError(cancelOrder(ctx, o.id, { reason: "x", restock: true }, meta), "FORBIDDEN");
    await expectAppError(getCommerceSettings(ctx), "FORBIDDEN");
  });
});

// ─── Online payments (Midtrans / Xendit through a fake HTTP client) ──────────

type Captured = { url: string; headers: Record<string, string>; body: unknown };

function fakeProvider(response: { status: number; json: unknown }) {
  const calls: Captured[] = [];
  const f: FetchLike = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return { ok: response.status < 400, status: response.status, json: async () => response.json };
  };
  setGatewayFetchForTests(f);
  return calls;
}

function midtransNotification(paymentId: string, status: string, gross: string, extra: Record<string, string> = {}) {
  const statusCode = status === "settlement" ? "200" : "201";
  return {
    order_id: paymentId,
    status_code: statusCode,
    gross_amount: gross,
    transaction_status: status,
    transaction_id: extra.transaction_id ?? `trx-${paymentId}`,
    signature_key: midtransSignature(paymentId, statusCode, gross, extra.key ?? SERVER_KEY),
    payment_type: "qris",
  };
}

async function onlineShop(label: string, stock = 20) {
  const s = await shop(label, stock);
  await savePaymentCredential(s.ctx, { provider: "MIDTRANS", mode: "SANDBOX", secrets: { serverKey: SERVER_KEY } }, meta);
  await updateCommerceSettings(s.ctx, settings({ onlineProvider: "MIDTRANS", paymentWindowMinutes: 30 }), meta);
  return s;
}

async function lastPayment(s: Shop, orderId: string) {
  return systemDb().payment.findFirstOrThrow({ where: { tenantId: s.tenant.id, orderId }, orderBy: { createdAt: "desc" } });
}

describe("online payments", () => {
  afterEach(() => setGatewayFetchForTests(undefined));

  it("stores credentials encrypted and never returns or logs the secret", async () => {
    const s = await onlineShop("rahasia");
    const row = await systemDb().paymentCredential.findFirstOrThrow({ where: { tenantId: s.tenant.id } });
    expect(Buffer.from(row.ciphertext).toString("utf8")).not.toContain(SERVER_KEY);
    expect(row.hint).toBe(SERVER_KEY.slice(-4));
    const view = await getCommerceSettings(s.ctx);
    expect(JSON.stringify(view)).not.toContain(SERVER_KEY);
    expect(view.credentials[0]).toMatchObject({ provider: "MIDTRANS", mode: "SANDBOX", webhookUrl: `https://app.platform.test/api/v1/webhooks/midtrans/${s.tenant.id}` });
    const audit = await systemDb().auditLog.findMany({ where: { tenantId: s.tenant.id } });
    expect(JSON.stringify(audit)).not.toContain(SERVER_KEY);

    // ADMINs do not get payments.manage
    const admin = await createUser("Admin");
    await addMember(s.ctx, { email: admin.email, role: "ADMIN", permissions: [] }, meta);
    const adminCtx = await contextFor(admin.id, s.tenant.id);
    await expectAppError(savePaymentCredential(adminCtx, { provider: "MIDTRANS", mode: "PRODUCTION", secrets: { serverKey: "x" } }, meta), "FORBIDDEN");
  });

  it("creates a Snap transaction with the server-computed amount and the tenant webhook", async () => {
    const s = await onlineShop("snap");
    const calls = fakeProvider({ status: 201, json: { token: "tok", redirect_url: "https://app.sandbox.midtrans.com/snap/v4/redirection/tok" } });
    const placed = await placeOrder(
      s.tenant.id,
      checkout(s, { channel: "ONLINE", shippingMethodId: s.deliveryId, address: { line: "Jl. Mawar 1", city: "bandung", province: "", postalCode: "" }, expectedTotal: 35000 }),
    );
    expect(placed.paymentUrl).toBe("https://app.sandbox.midtrans.com/snap/v4/redirection/tok");
    expect(placed.whatsappUrl).toBeNull();
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call.url).toBe("https://app.sandbox.midtrans.com/snap/v1/transactions");
    expect(call.headers.authorization).toBe(`Basic ${Buffer.from(`${SERVER_KEY}:`).toString("base64")}`);
    expect(call.headers["x-override-notification"]).toBe(webhookUrl("MIDTRANS", s.tenant.id));
    const o = await orderRow(s, placed.number);
    const p = await lastPayment(s, o.id);
    expect(call.body).toMatchObject({
      transaction_details: { order_id: p.id, gross_amount: 35000 },
      expiry: { unit: "minutes", duration: 30 },
      callbacks: { finish: placed.statusUrl },
      customer_details: { phone: "+6281299990001" },
    });
    expect(call.body).toHaveProperty("item_details", [
      { id: s.variantId, name: "Kopi Bubuk (250 g)", price: 10000, quantity: 2 },
      { id: "ongkir", name: "Ongkir: Kurir toko", price: 15000, quantity: 1 },
    ]);
    expect(p).toMatchObject({ status: "PENDING", amount: 35000, mode: "SANDBOX", redirectUrl: placed.paymentUrl });
    expect(o).toMatchObject({ status: "PENDING", paymentStatus: "PENDING" });
    // a delivery whose fee is quoted later cannot be paid online
    await expectAppError(
      placeOrder(s.tenant.id, checkout(s, { channel: "ONLINE", shippingMethodId: s.quoteLaterId, address: { line: "Jl. X", city: "Medan", province: "", postalCode: "" }, expectedTotal: 20000 })),
      "VALIDATION_FAILED",
    );
  });

  it("cancels the order and releases stock when the provider rejects the request", async () => {
    const s = await onlineShop("gagal", 5);
    fakeProvider({ status: 500, json: { error_messages: ["down"] } });
    await expectAppError(placeOrder(s.tenant.id, checkout(s, { channel: "ONLINE" })), "UPSTREAM_FAILED");
    const [o] = await systemDb().order.findMany({ where: { tenantId: s.tenant.id } });
    expect(o).toMatchObject({ status: "CANCELLED" });
    expect((await lastPayment(s, o.id)).status).toBe("FAILED");
    expect(await balance(s)).toEqual({ onHand: 5, reserved: 0 });
  });

  it("processes a verified settlement exactly once, even when delivered repeatedly in parallel (test #5)", async () => {
    const s = await onlineShop("lunas");
    fakeProvider({ status: 201, json: { token: "t", redirect_url: "https://app.sandbox.midtrans.com/snap/v4/redirection/t" } });
    const placed = await placeOrder(s.tenant.id, checkout(s, { channel: "ONLINE" }));
    const o = await orderRow(s, placed.number);
    const p = await lastPayment(s, o.id);
    const body = midtransNotification(p.id, "settlement", "20000.00");

    const outcomes = await Promise.all(Array.from({ length: 5 }, () => handlePaymentNotification("MIDTRANS", s.tenant.id, body, new Headers())));
    expect(outcomes.filter((x) => x === "processed")).toHaveLength(1);
    expect(outcomes.filter((x) => x === "duplicate")).toHaveLength(4);
    expect(await handlePaymentNotification("MIDTRANS", s.tenant.id, body, new Headers())).toBe("duplicate");

    expect(await orderRow(s, placed.number)).toMatchObject({ status: "CONFIRMED", paymentStatus: "PAID", needsAttention: false, expiresAt: null });
    expect(await lastPayment(s, o.id)).toMatchObject({ status: "PAID", providerReference: body.transaction_id });
    expect((await movements(s, o.id)).map((m) => [m.kind, m.quantity])).toEqual([["SALE", -2]]);
    expect(await balance(s)).toEqual({ onHand: 18, reserved: 0 });
    expect(await systemDb().paymentWebhookEvent.count({ where: { tenantId: s.tenant.id } })).toBe(1);
    expect((await getOrderByToken(s.tenant.id, tokenOf(placed.statusUrl)))?.timeline.map((e) => e.message)).toContain("Pembayaran diterima.");
  });

  it("rejects forged or other-tenant notifications", async () => {
    const s = await onlineShop("palsu");
    fakeProvider({ status: 201, json: { token: "t", redirect_url: "https://app.sandbox.midtrans.com/snap/v4/redirection/t" } });
    const o = await orderRow(s, (await placeOrder(s.tenant.id, checkout(s, { channel: "ONLINE" }))).number);
    const p = await lastPayment(s, o.id);

    await expectAppError(handlePaymentNotification("MIDTRANS", s.tenant.id, midtransNotification(p.id, "settlement", "20000.00", { key: "wrong-key" }), new Headers()), "UNAUTHENTICATED");
    const tampered = { ...midtransNotification(p.id, "settlement", "20000.00"), gross_amount: "1.00" };
    await expectAppError(handlePaymentNotification("MIDTRANS", s.tenant.id, tampered, new Headers()), "UNAUTHENTICATED");
    await expectAppError(handlePaymentNotification("MIDTRANS", s.tenant.id, { hello: "world" }, new Headers()), "UNAUTHENTICATED");

    // signed with tenant A's key, sent to tenant B's URL: B has no Midtrans credential
    const other = await shop("lain");
    await expectAppError(handlePaymentNotification("MIDTRANS", other.tenant.id, midtransNotification(p.id, "settlement", "20000.00"), new Headers()), "NOT_FOUND");
    // B with its own key cannot move A's payment either
    await savePaymentCredential(other.ctx, { provider: "MIDTRANS", mode: "SANDBOX", secrets: { serverKey: "other-key" } }, meta);
    expect(await handlePaymentNotification("MIDTRANS", other.tenant.id, midtransNotification(p.id, "settlement", "20000.00", { key: "other-key" }), new Headers())).toBe("unknown_payment");

    expect(await orderRow(s, o.number)).toMatchObject({ status: "PENDING" });
    expect(await systemDb().paymentWebhookEvent.count({ where: { tenantId: s.tenant.id } })).toBe(0);
  });

  it("flags an amount mismatch instead of confirming", async () => {
    const s = await onlineShop("selisih");
    fakeProvider({ status: 201, json: { token: "t", redirect_url: "https://app.sandbox.midtrans.com/snap/v4/redirection/t" } });
    const o = await orderRow(s, (await placeOrder(s.tenant.id, checkout(s, { channel: "ONLINE" }))).number);
    const p = await lastPayment(s, o.id);
    expect(await handlePaymentNotification("MIDTRANS", s.tenant.id, midtransNotification(p.id, "settlement", "15000.00"), new Headers())).toBe("amount_mismatch");
    expect(await orderRow(s, o.number)).toMatchObject({ status: "PENDING", needsAttention: true });
    expect((await lastPayment(s, o.id)).status).toBe("PENDING");
    await clearOrderAttention(s.ctx, o.id, "Sudah dicek di dasbor Midtrans", meta);
    expect((await orderRow(s, o.number)).needsAttention).toBe(false);
  });

  it("a failed attempt can be retried; a payment after expiry is honoured and flagged", async () => {
    const s = await onlineShop("telat");
    fakeProvider({ status: 201, json: { token: "t", redirect_url: "https://app.sandbox.midtrans.com/snap/v4/redirection/t" } });
    const placed = await placeOrder(s.tenant.id, checkout(s, { channel: "ONLINE" }));
    const o = await orderRow(s, placed.number);
    const first = await lastPayment(s, o.id);

    await expectAppError(retryPayment(s.tenant.id, tokenOf(placed.statusUrl)), "CONFLICT"); // still pending
    expect(await handlePaymentNotification("MIDTRANS", s.tenant.id, midtransNotification(first.id, "expire", "20000.00"), new Headers())).toBe("processed");
    expect(await orderRow(s, o.number)).toMatchObject({ status: "PENDING", paymentStatus: "UNPAID" });
    expect((await getOrderByToken(s.tenant.id, tokenOf(placed.statusUrl)))?.canRetryPayment).toBe(true);
    await retryPayment(s.tenant.id, tokenOf(placed.statusUrl));
    const second = await lastPayment(s, o.id);
    expect(second.id).not.toBe(first.id);

    // the order then expires before the buyer pays...
    await systemDb().order.update({ where: { id: o.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expireDueOrders();
    expect(await orderRow(s, o.number)).toMatchObject({ status: "EXPIRED" });
    expect(await balance(s)).toEqual({ onHand: 20, reserved: 0 });
    // ...and the payment arrives late: stock is still there, so the order is confirmed and flagged
    expect(await handlePaymentNotification("MIDTRANS", s.tenant.id, midtransNotification(second.id, "settlement", "20000.00", { transaction_id: "trx-late" }), new Headers())).toBe("processed");
    expect(await orderRow(s, o.number)).toMatchObject({ status: "CONFIRMED", paymentStatus: "PAID", needsAttention: true });
    expect(await balance(s)).toEqual({ onHand: 18, reserved: 0 });
  });

  it("verifies Xendit callbacks with the tenant's callback token", async () => {
    const s = await shop("xendit");
    await savePaymentCredential(s.ctx, { provider: "XENDIT", mode: "SANDBOX", secrets: { secretKey: "xnd_development_secret", callbackToken: "cb-token-123" } }, meta);
    await updateCommerceSettings(s.ctx, settings({ onlineProvider: "XENDIT" }), meta);
    const calls = fakeProvider({ status: 200, json: { id: "inv_1", invoice_url: "https://checkout-staging.xendit.co/web/inv_1" } });
    const placed = await placeOrder(s.tenant.id, checkout(s, { channel: "ONLINE" }));
    expect(placed.paymentUrl).toBe("https://checkout-staging.xendit.co/web/inv_1");
    expect(calls[0].url).toBe("https://api.xendit.co/v2/invoices");
    expect(calls[0].headers.authorization).toBe(`Basic ${Buffer.from("xnd_development_secret:").toString("base64")}`);
    const o = await orderRow(s, placed.number);
    const p = await lastPayment(s, o.id);
    expect(calls[0].body).toMatchObject({ external_id: p.id, amount: 20000 });

    const callback = { id: "inv_1", external_id: p.id, status: "PAID", amount: 20000, paid_amount: 20000 };
    await expectAppError(handlePaymentNotification("XENDIT", s.tenant.id, callback, new Headers({ "x-callback-token": "wrong" })), "UNAUTHENTICATED");
    expect(await handlePaymentNotification("XENDIT", s.tenant.id, callback, new Headers({ "x-callback-token": "cb-token-123" }))).toBe("processed");
    expect(await orderRow(s, o.number)).toMatchObject({ status: "CONFIRMED", paymentStatus: "PAID" });
  });
});
