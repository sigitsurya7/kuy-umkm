import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { OrderChannel, OrderStatus, PaymentProvider, PaymentStatus, ProductType, ShippingMethodKind } from "@/generated/prisma/client";
import { formatRupiah } from "@/lib/format";
import { formatIndonesianPhone } from "@/lib/phone";
import { env } from "@/server/config/env";
import { nextDocumentNumber } from "@/server/db/counters";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, notFound } from "@/server/errors";
import { log } from "@/server/log";
import { reserveStock } from "@/server/modules/inventory/ledger";
import { mediaUrl } from "@/server/modules/media/media.service";
import { storefrontOrigin } from "@/server/modules/seo/seo";
import { loadEntitlements } from "@/server/modules/subscription/limits";
import { addEvent, lockOrder, ORDER_REF, releaseOrderStock } from "./order-flow";
import type { CartInput, CheckoutInput } from "./schemas";
import { loadGateway, readSettings, webhookUrl } from "./settings.service";

/**
 * Public checkout (storefront). The tenant comes from the verified host
 * (proxy). Prices, availability and shipping fees are always computed here;
 * nothing the browser sends about money is trusted except `expectedTotal`,
 * which only guards against charging a total the buyer did not see.
 */

/** Reservations outlive the order deadline a little, so the expiry job (not the reservation sweep) resolves them. */
const RESERVATION_GRACE_MS = 10 * 60 * 1000;

export type QuoteLine = {
  variantId: string;
  productName: string;
  productSlug: string;
  variantTitle: string;
  productType: ProductType;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  /** null = not stock-tracked. */
  available: number | null;
  image: string | null;
};

export type ShippingOption = { id: string; name: string; kind: ShippingMethodKind; fee: number | null; description: string | null; areas: string[] };

export type Quote = {
  lines: QuoteLine[];
  /** Variants in the cart that can no longer be bought (unpublished, deleted, inactive). */
  unavailable: string[];
  subtotal: number;
  needsShipping: boolean;
  shippingOptions: ShippingOption[];
  channels: { whatsapp: boolean; online: boolean };
  checkoutNote: string | null;
};

function mergeLines(lines: CartInput["lines"]) {
  const merged = new Map<string, number>();
  for (const l of lines) merged.set(l.variantId, (merged.get(l.variantId) ?? 0) + l.quantity);
  return [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
}

async function priceLines(tx: TenantTx, tenantId: string, input: CartInput["lines"]) {
  const lines = mergeLines(input);
  const variants = await tx.productVariant.findMany({
    where: { tenantId, id: { in: lines.map((l) => l.variantId) }, isActive: true, product: { status: "PUBLISHED", deletedAt: null } },
    select: {
      id: true,
      title: true,
      sku: true,
      price: true,
      product: {
        select: {
          name: true,
          slug: true,
          type: true,
          trackInventory: true,
          images: { orderBy: { position: "asc" }, take: 1, select: { media: { select: { objectKey: true } } } },
        },
      },
    },
  });
  const byId = new Map(variants.map((v) => [v.id, v]));
  const tracked = variants.filter((v) => v.product.trackInventory).map((v) => v.id);
  const balances = tracked.length
    ? await tx.inventoryBalance.findMany({
        where: { tenantId, variantId: { in: tracked }, warehouse: { isDefault: true, isActive: true } },
        select: { variantId: true, onHand: true, reserved: true },
      })
    : [];
  const available = new Map(balances.map((b) => [b.variantId, b.onHand - b.reserved]));

  const priced: (QuoteLine & { sku: string | null; tracksInventory: boolean })[] = [];
  const unavailable: string[] = [];
  for (const l of lines) {
    const v = byId.get(l.variantId);
    if (!v) {
      unavailable.push(l.variantId);
      continue;
    }
    priced.push({
      variantId: v.id,
      productName: v.product.name,
      productSlug: v.product.slug,
      variantTitle: v.title,
      productType: v.product.type,
      unitPrice: v.price,
      quantity: l.quantity,
      lineTotal: v.price * l.quantity,
      available: v.product.trackInventory ? Math.max(0, available.get(v.id) ?? 0) : null,
      image: v.product.images[0] ? mediaUrl(v.product.images[0].media.objectKey) : null,
      sku: v.sku,
      tracksInventory: v.product.trackInventory,
    });
  }
  return { priced, unavailable };
}

async function channelsFor(tx: TenantTx, tenantId: string) {
  const settings = await readSettings(tx, tenantId);
  const profile = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId }, select: { name: true, whatsappNumber: true } });
  // A plan downgrade switches online payment off without touching the settings.
  const entitled = settings.onlineProvider ? (await loadEntitlements(tx, tenantId)).onlinePayments : false;
  const credential = entitled && settings.onlineProvider
    ? await tx.paymentCredential.findUnique({ where: { tenantId_provider: { tenantId, provider: settings.onlineProvider } }, select: { id: true } })
    : null;
  return {
    settings,
    profile,
    whatsapp: settings.checkoutEnabled && settings.whatsappEnabled && !!profile.whatsappNumber,
    online: settings.checkoutEnabled && !!settings.onlineProvider && !!credential,
  };
}

async function activeShippingOptions(tx: TenantTx, tenantId: string): Promise<ShippingOption[]> {
  const methods = await tx.shippingMethod.findMany({ where: { tenantId, isActive: true }, orderBy: [{ position: "asc" }, { name: "asc" }] });
  return methods.map((m) => ({ id: m.id, name: m.name, kind: m.kind, fee: m.fee, description: m.description, areas: m.areas }));
}

/** Is checkout available at all for this storefront? (Used to show "add to cart".) */
export async function checkoutAvailability(tenantId: string) {
  return withTenant(tenantId, async (tx) => {
    const c = await channelsFor(tx, tenantId);
    return { whatsapp: c.whatsapp, online: c.online };
  });
}

/** Drops the internal fields (SKU, stock tracking) before a line goes to the browser. */
function toQuoteLine(l: QuoteLine): QuoteLine {
  return {
    variantId: l.variantId,
    productName: l.productName,
    productSlug: l.productSlug,
    variantTitle: l.variantTitle,
    productType: l.productType,
    unitPrice: l.unitPrice,
    quantity: l.quantity,
    lineTotal: l.lineTotal,
    available: l.available,
    image: l.image,
  };
}

export async function quoteCart(tenantId: string, input: CartInput): Promise<Quote> {
  return withTenant(tenantId, async (tx) => {
    const { priced, unavailable } = await priceLines(tx, tenantId, input.lines);
    const c = await channelsFor(tx, tenantId);
    return {
      lines: priced.map(toQuoteLine),
      unavailable,
      subtotal: priced.reduce((s, l) => s + l.lineTotal, 0),
      needsShipping: priced.some((l) => l.productType === "PHYSICAL"),
      shippingOptions: await activeShippingOptions(tx, tenantId),
      channels: { whatsapp: c.whatsapp, online: c.online },
      checkoutNote: c.settings.checkoutNote,
    };
  });
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function primaryOrigin(tx: TenantTx, tenantId: string) {
  const d = await tx.tenantDomain.findFirst({ where: { tenantId, isPrimary: true, status: "ACTIVE" }, select: { hostname: true } });
  if (!d) throw new Error(`Tenant ${tenantId} has no active primary domain`);
  const e = env();
  return storefrontOrigin(d.hostname, e.STOREFRONT_PROTOCOL, e.STOREFRONT_PORT);
}

export const orderStatusPath = (token: string) => `/pesanan/${token}`;

export type PlacedOrder = {
  number: string;
  statusUrl: string;
  /** WhatsApp orders: wa.me link with the order summary. */
  whatsappUrl: string | null;
  /** Online orders: the provider's payment page. */
  paymentUrl: string | null;
};

export async function placeOrder(tenantId: string, input: CheckoutInput): Promise<PlacedOrder> {
  if (input.website) throw new AppError("VALIDATION_FAILED", "Permintaan tidak valid.");

  const placed = await withTenant(tenantId, async (tx) => {
    const c = await channelsFor(tx, tenantId);
    if (input.channel === "WHATSAPP" && !c.whatsapp) throw new AppError("CONFLICT", "Pemesanan lewat WhatsApp sedang tidak tersedia.");
    if (input.channel === "ONLINE" && !c.online) throw new AppError("CONFLICT", "Pembayaran online sedang tidak tersedia.");

    const { priced, unavailable } = await priceLines(tx, tenantId, input.lines);
    if (unavailable.length) throw new AppError("CONFLICT", "Beberapa produk di keranjang sudah tidak tersedia.", { reason: "UNAVAILABLE", unavailable });

    const subtotal = priced.reduce((s, l) => s + l.lineTotal, 0);
    const needsShipping = priced.some((l) => l.productType === "PHYSICAL");
    const shipping = needsShipping ? await resolveShipping(tx, tenantId, input) : null;
    const total = subtotal + (shipping?.fee ?? 0);
    if (total !== input.expectedTotal) {
      throw new AppError("CONFLICT", "Harga atau ongkir berubah. Periksa kembali total pesanan.", { reason: "PRICE_CHANGED", total });
    }

    const customerId = await upsertCustomer(tx, tenantId, input);
    const number = await nextDocumentNumber(tx, tenantId, "INV");
    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    const holdMs = input.channel === "WHATSAPP" ? c.settings.whatsappHoldHours * 3_600_000 : c.settings.paymentWindowMinutes * 60_000;
    const expiresAt = new Date(now.getTime() + holdMs);

    const order = await tx.order.create({
      data: {
        tenantId,
        number,
        channel: input.channel,
        accessTokenHash: sha256(token),
        customerId,
        customerName: input.customer.name,
        customerPhone: input.customer.phone,
        customerEmail: input.customer.email,
        shippingMethodName: shipping?.name ?? null,
        shippingKind: shipping?.kind ?? null,
        shippingFee: shipping ? shipping.fee : null,
        shippingAddress: shipping?.kind === "DELIVERY" ? (input.address?.line ?? null) : null,
        shippingCity: shipping?.kind === "DELIVERY" ? (input.address?.city ?? null) : null,
        shippingProvince: shipping?.kind === "DELIVERY" ? (input.address?.province ?? null) : null,
        shippingPostalCode: shipping?.kind === "DELIVERY" ? (input.address?.postalCode ?? null) : null,
        note: input.note,
        subtotal,
        total,
        expiresAt,
        placedAt: now,
        items: {
          create: priced.map((l, position) => ({
            variantId: l.variantId,
            productType: l.productType,
            productName: l.productName,
            variantTitle: l.variantTitle,
            sku: l.sku,
            unitPrice: l.unitPrice,
            quantity: l.quantity,
            lineTotal: l.lineTotal,
            tracksInventory: l.tracksInventory,
            position,
          })),
        },
      },
    });

    // Hold stock; stable order (variant id) so concurrent checkouts cannot deadlock.
    const tracked = priced.filter((l) => l.tracksInventory).sort((a, b) => a.variantId.localeCompare(b.variantId));
    if (tracked.length) {
      const warehouse = await tx.warehouse.findFirst({ where: { tenantId, isDefault: true, isActive: true }, select: { id: true } });
      if (!warehouse) throw new AppError("INSUFFICIENT_STOCK", "Stok produk belum tersedia.");
      for (const l of tracked) {
        await reserveStock(
          tx,
          tenantId,
          { warehouseId: warehouse.id, variantId: l.variantId, quantity: l.quantity, referenceType: ORDER_REF, referenceId: order.id, expiresAt: new Date(expiresAt.getTime() + RESERVATION_GRACE_MS) },
          l.variantTitle ? `${l.productName} — ${l.variantTitle}` : l.productName,
        );
      }
    }

    await addEvent(tx, order, { type: "SYSTEM", userId: null }, "order.placed", input.channel === "WHATSAPP" ? "Pesanan dibuat lewat WhatsApp." : "Pesanan dibuat; menunggu pembayaran online.");

    const origin = await primaryOrigin(tx, tenantId);
    const statusUrl = `${origin}${orderStatusPath(token)}`;
    const payment =
      input.channel === "ONLINE" && c.settings.onlineProvider
        ? await tx.payment.create({
            data: { tenantId, orderId: order.id, provider: c.settings.onlineProvider, mode: await credentialMode(tx, tenantId, c.settings.onlineProvider), amount: total, expiresAt },
          })
        : null;
    return {
      order,
      priced,
      statusUrl,
      businessName: c.profile.name,
      whatsappNumber: c.profile.whatsappNumber,
      payment,
      paymentWindowMinutes: c.settings.paymentWindowMinutes,
    };
  });

  if (input.channel === "WHATSAPP") {
    return {
      number: placed.order.number,
      statusUrl: placed.statusUrl,
      whatsappUrl: placed.whatsappNumber ? `https://wa.me/${placed.whatsappNumber}?text=${encodeURIComponent(whatsappMessage(placed))}` : null,
      paymentUrl: null,
    };
  }

  if (!placed.payment) throw new Error("online order without payment");
  const paymentUrl = await createProviderPayment(tenantId, placed.order.id, placed.payment.id, placed.statusUrl, placed.paymentWindowMinutes, "cancel-order");
  return { number: placed.order.number, statusUrl: placed.statusUrl, whatsappUrl: null, paymentUrl };
}

async function resolveShipping(tx: TenantTx, tenantId: string, input: CheckoutInput) {
  if (!input.shippingMethodId) throw new AppError("VALIDATION_FAILED", "Pilih cara pengiriman.", { field: "shippingMethodId" });
  const m = await tx.shippingMethod.findFirst({ where: { id: input.shippingMethodId, tenantId, isActive: true } });
  if (!m) throw new AppError("CONFLICT", "Cara pengiriman tidak tersedia lagi.", { reason: "PRICE_CHANGED" });
  if (m.kind === "DELIVERY") {
    if (!input.address) throw new AppError("VALIDATION_FAILED", "Alamat pengiriman wajib diisi.", { field: "address" });
    const city = input.address.city.trim().toLowerCase();
    if (m.areas.length && !m.areas.includes(city)) {
      throw new AppError("VALIDATION_FAILED", `${m.name} hanya melayani: ${m.areas.join(", ")}.`, { field: "shippingMethodId" });
    }
    if (input.channel === "ONLINE" && m.fee === null) {
      throw new AppError("VALIDATION_FAILED", "Ongkir untuk cara pengiriman ini dikonfirmasi penjual; pilih pesan lewat WhatsApp.", { field: "shippingMethodId" });
    }
  }
  return { name: m.name, kind: m.kind, fee: m.fee };
}

/** Finds the tenant's customer by phone or creates one; concurrent checkouts with the same phone converge. */
async function upsertCustomer(tx: TenantTx, tenantId: string, input: CheckoutInput): Promise<string> {
  const a = input.address;
  await tx.$executeRaw`
    INSERT INTO customers (id, tenant_id, name, phone, email, address_line, city, province, postal_code, created_at, updated_at)
    VALUES (gen_random_uuid(), ${tenantId}::uuid, ${input.customer.name}, ${input.customer.phone}, ${input.customer.email},
            ${a?.line ?? null}, ${a?.city ?? null}, ${a?.province ?? null}, ${a?.postalCode ?? null}, now(), now())
    ON CONFLICT (tenant_id, phone) WHERE phone IS NOT NULL AND deleted_at IS NULL DO NOTHING`;
  const c = await tx.customer.findFirstOrThrow({ where: { tenantId, phone: input.customer.phone, deletedAt: null }, select: { id: true } });
  return c.id;
}

function whatsappMessage(p: {
  order: { number: string; subtotal: number; total: number; shippingMethodName: string | null; shippingFee: number | null; shippingKind: ShippingMethodKind | null; shippingAddress: string | null; shippingCity: string | null; customerName: string; customerPhone: string; note: string | null };
  priced: QuoteLine[];
  businessName: string;
  statusUrl: string;
}) {
  const o = p.order;
  const lines = [
    `Halo ${p.businessName}, saya ingin memesan (${o.number}):`,
    ...p.priced.map((l) => `- ${l.quantity} × ${l.productName}${l.variantTitle ? ` (${l.variantTitle})` : ""} = ${formatRupiah(l.lineTotal)}`),
    `Subtotal: ${formatRupiah(o.subtotal)}`,
  ];
  if (o.shippingMethodName) {
    lines.push(`Pengiriman: ${o.shippingMethodName} — ${o.shippingFee === null ? "ongkir mohon dikonfirmasi" : o.shippingFee === 0 ? "gratis" : formatRupiah(o.shippingFee)}`);
  }
  lines.push(`Total: ${formatRupiah(o.total)}${o.shippingFee === null && o.shippingKind === "DELIVERY" ? " + ongkir" : ""}`);
  lines.push("", `Nama: ${o.customerName}`, `No. WA: ${formatIndonesianPhone(o.customerPhone)}`);
  if (o.shippingAddress) lines.push(`Alamat: ${o.shippingAddress}, ${o.shippingCity ?? ""}`);
  if (o.note) lines.push(`Catatan: ${o.note}`);
  lines.push("", `Status pesanan: ${p.statusUrl}`);
  return lines.join("\n");
}

/**
 * Calls the provider outside any transaction (no locks held during HTTP).
 * On failure the order is cancelled and its stock released, then a 502 is returned.
 */
async function createProviderPayment(
  tenantId: string,
  orderId: string,
  paymentId: string,
  statusUrl: string,
  windowMinutes: number,
  onFailure: "cancel-order" | "keep-order",
): Promise<string> {
  const ctx = await withTenant(tenantId, async (tx) => {
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { orderBy: { position: "asc" } } } });
    const loaded = await loadGateway(tx, tenantId, payment.provider);
    const profile = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId }, select: { name: true } });
    return { payment, order, loaded, businessName: profile.name };
  });
  const { payment, order, loaded } = ctx;
  try {
    if (!loaded) throw new Error("payment credentials missing");
    const items = order.items.map((i) => ({ id: i.variantId, name: i.variantTitle ? `${i.productName} (${i.variantTitle})` : i.productName, price: i.unitPrice, quantity: i.quantity }));
    if (order.shippingFee) items.push({ id: "ongkir", name: `Ongkir: ${order.shippingMethodName ?? ""}`.trim(), price: order.shippingFee, quantity: 1 });
    const created = await loaded.gateway.createPayment({
      paymentId: payment.id,
      amount: payment.amount,
      items,
      customer: { name: order.customerName, phone: order.customerPhone, email: order.customerEmail },
      description: `${ctx.businessName} — ${order.number}`,
      expiresInMinutes: windowMinutes,
      returnUrl: statusUrl,
      notificationUrl: webhookUrl(payment.provider, tenantId),
    });
    await withTenant(tenantId, async (tx) => {
      await tx.payment.update({ where: { id: payment.id }, data: { redirectUrl: created.redirectUrl, providerReference: created.providerReference } });
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "PENDING" } });
    });
    return created.redirectUrl;
  } catch (error) {
    log.error("payment_create_failed", { tenantId, orderId, provider: payment.provider, error });
    await withTenant(tenantId, async (tx) => {
      const locked = await lockOrder(tx, tenantId, orderId);
      await tx.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
      if (!locked || locked.status !== "PENDING" || onFailure === "keep-order") return;
      await releaseOrderStock(tx, tenantId, orderId, "RELEASED");
      await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: "Pembayaran tidak dapat dibuat.", expiresAt: null } });
      await addEvent(tx, locked, { type: "SYSTEM", userId: null }, "payment.create_failed", "Penyedia pembayaran tidak dapat dihubungi; pesanan dibatalkan otomatis.");
    });
    throw new AppError("UPSTREAM_FAILED", "Pembayaran online sedang gangguan. Coba lagi atau pesan lewat WhatsApp.");
  }
}

// ─── Buyer's order status page ──────────────────────────────────────────────

export type PublicOrderView = {
  number: string;
  channel: OrderChannel;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  placedAt: Date;
  expiresAt: Date | null;
  items: { name: string; variantTitle: string; quantity: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  shippingMethodName: string | null;
  shippingFee: number | null;
  shippingKind: ShippingMethodKind | null;
  total: number;
  courier: string | null;
  trackingNumber: string | null;
  /** Current payment page for a pending online order. */
  paymentUrl: string | null;
  /** A new payment can be started (previous attempt failed, order still open). */
  canRetryPayment: boolean;
  timeline: { message: string; at: Date }[];
};

const BUYER_EVENTS = new Set(["order.placed", "order.confirmed", "order.shipped", "order.completed", "order.cancelled", "order.expired", "payment.paid"]);

/** Order looked up by its secret token; the token is the only credential. */
export async function getOrderByToken(tenantId: string, token: string): Promise<PublicOrderView | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return withTenant(tenantId, async (tx) => {
    const o = await tx.order.findFirst({
      where: { tenantId, accessTokenHash: sha256(token) },
      include: { items: { orderBy: { position: "asc" } }, payments: { orderBy: { createdAt: "desc" }, take: 1 }, events: { orderBy: { createdAt: "asc" } } },
    });
    if (!o) return null;
    const last = o.payments[0];
    const open = o.status === "PENDING" && o.channel === "ONLINE" && (o.expiresAt?.getTime() ?? 0) > Date.now();
    return {
      number: o.number,
      channel: o.channel,
      status: o.status,
      paymentStatus: o.paymentStatus,
      placedAt: o.placedAt,
      expiresAt: o.status === "PENDING" ? o.expiresAt : null,
      items: o.items.map((i) => ({ name: i.productName, variantTitle: i.variantTitle, quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: i.lineTotal })),
      subtotal: o.subtotal,
      shippingMethodName: o.shippingMethodName,
      shippingFee: o.shippingFee,
      shippingKind: o.shippingKind,
      total: o.total,
      courier: o.courier,
      trackingNumber: o.trackingNumber,
      paymentUrl: open && last?.status === "PENDING" ? last.redirectUrl : null,
      canRetryPayment: open && (!last || last.status === "FAILED" || last.status === "EXPIRED"),
      timeline: o.events.filter((e) => BUYER_EVENTS.has(e.type)).map((e) => ({ message: e.message, at: e.createdAt })),
    };
  });
}

/** Starts a new payment attempt for an open online order whose last attempt failed. */
export async function retryPayment(tenantId: string, token: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw notFound("Pesanan");
  const prepared = await withTenant(tenantId, async (tx) => {
    const found = await tx.order.findFirst({ where: { tenantId, accessTokenHash: sha256(token) }, select: { id: true } });
    if (!found) throw notFound("Pesanan");
    const order = await lockOrder(tx, tenantId, found.id);
    if (!order || order.status !== "PENDING" || order.channel !== "ONLINE" || !order.expiresAt || order.expiresAt <= new Date()) {
      throw new AppError("CONFLICT", "Pesanan ini tidak menunggu pembayaran.");
    }
    const last = await tx.payment.findFirst({ where: { tenantId, orderId: order.id }, orderBy: { createdAt: "desc" } });
    if (last && (last.status === "PENDING" || last.status === "PAID")) throw new AppError("CONFLICT", "Pembayaran sebelumnya masih berjalan.");
    const settings = await readSettings(tx, tenantId);
    const provider: PaymentProvider | null = settings.onlineProvider ?? last?.provider ?? null;
    if (!provider) throw new AppError("CONFLICT", "Pembayaran online sedang tidak tersedia.");
    const payment = await tx.payment.create({ data: { tenantId, orderId: order.id, provider, mode: await credentialMode(tx, tenantId, provider), amount: order.total, expiresAt: order.expiresAt } });
    const minutes = Math.max(1, Math.ceil((order.expiresAt.getTime() - Date.now()) / 60_000));
    return { orderId: order.id, paymentId: payment.id, statusUrl: `${await primaryOrigin(tx, tenantId)}${orderStatusPath(token)}`, minutes };
  });
  return createProviderPayment(tenantId, prepared.orderId, prepared.paymentId, prepared.statusUrl, prepared.minutes, "keep-order");
}

async function credentialMode(tx: TenantTx, tenantId: string, provider: PaymentProvider) {
  const c = await tx.paymentCredential.findUnique({ where: { tenantId_provider: { tenantId, provider } }, select: { mode: true } });
  if (!c) throw new AppError("CONFLICT", "Pembayaran online sedang tidak tersedia.");
  return c.mode;
}
