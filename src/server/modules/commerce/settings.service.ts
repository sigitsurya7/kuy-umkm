import "server-only";
import type { PaymentProvider } from "@/generated/prisma/client";
import { env } from "@/server/config/env";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { assertFeature } from "@/server/modules/subscription/limits";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { decryptSecret, encryptSecret } from "@/server/security/secrets";
import { gatewayFor, PROVIDER_SECRETS } from "./gateways";
import type { PaymentGateway } from "./gateways/types";
import type { CommerceSettingsInput, PaymentCredentialInput, ShippingMethodInput } from "./schemas";

export type CommerceSettingsView = CommerceSettingsInput;

export const DEFAULT_SETTINGS: CommerceSettingsView = {
  checkoutEnabled: false,
  whatsappEnabled: true,
  onlineProvider: null,
  whatsappHoldHours: 24,
  paymentWindowMinutes: 60,
  checkoutNote: null,
};

export async function readSettings(tx: TenantTx, tenantId: string): Promise<CommerceSettingsView> {
  const s = await tx.commerceSettings.findUnique({ where: { tenantId } });
  if (!s) return DEFAULT_SETTINGS;
  return {
    checkoutEnabled: s.checkoutEnabled,
    whatsappEnabled: s.whatsappEnabled,
    onlineProvider: s.onlineProvider,
    whatsappHoldHours: s.whatsappHoldHours,
    paymentWindowMinutes: s.paymentWindowMinutes,
    checkoutNote: s.checkoutNote,
  };
}

/** Per-tenant webhook URL on the app host; shown to the seller for the provider dashboard. */
export function webhookUrl(provider: PaymentProvider, tenantId: string) {
  return `${env().APP_ORIGIN}/api/v1/webhooks/${provider.toLowerCase()}/${tenantId}`;
}

export async function getCommerceSettings(ctx: TenantContext) {
  authorize(ctx, "business.update");
  return withTenant(ctx.tenantId, async (tx) => {
    const settings = await readSettings(tx, ctx.tenantId);
    const credentials = await tx.paymentCredential.findMany({
      where: { tenantId: ctx.tenantId },
      select: { provider: true, mode: true, hint: true, updatedAt: true },
      orderBy: { provider: "asc" },
    });
    const profile = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId: ctx.tenantId }, select: { whatsappNumber: true } });
    const warehouse = await tx.warehouse.findFirst({ where: { tenantId: ctx.tenantId, isDefault: true, isActive: true }, select: { name: true } });
    return {
      settings,
      credentials: credentials.map((c) => ({ ...c, webhookUrl: webhookUrl(c.provider, ctx.tenantId) })),
      hasWhatsappNumber: !!profile.whatsappNumber,
      defaultWarehouse: warehouse?.name ?? null,
    };
  });
}

export async function updateCommerceSettings(ctx: TenantContext, input: CommerceSettingsInput, meta: RequestMeta) {
  authorize(ctx, "business.update");
  await withTenant(ctx.tenantId, async (tx) => {
    if (input.checkoutEnabled && !input.whatsappEnabled && !input.onlineProvider) {
      throw new AppError("VALIDATION_FAILED", "Aktifkan minimal satu cara pesan: WhatsApp atau bayar online.");
    }
    if (input.whatsappEnabled && input.checkoutEnabled) {
      const p = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId: ctx.tenantId }, select: { whatsappNumber: true } });
      if (!p.whatsappNumber) throw new AppError("VALIDATION_FAILED", "Isi nomor WhatsApp di Profil bisnis untuk menerima pesanan WhatsApp.", { field: "whatsappEnabled" });
    }
    if (input.onlineProvider) {
      await assertFeature(tx, ctx.tenantId, "onlinePayments");
      const cred = await tx.paymentCredential.findUnique({ where: { tenantId_provider: { tenantId: ctx.tenantId, provider: input.onlineProvider } } });
      if (!cred) throw new AppError("VALIDATION_FAILED", "Simpan kunci API penyedia pembayaran terlebih dahulu.", { field: "onlineProvider" });
    }
    await tx.commerceSettings.upsert({ where: { tenantId: ctx.tenantId }, create: { tenantId: ctx.tenantId, ...input }, update: input });
    await recordAudit(tx, audit(ctx, "commerce.settings_updated", "commerce_settings", ctx.tenantId, { ...input }, meta));
  });
}

// ─── Shipping methods ───────────────────────────────────────────────────────

export async function listShippingMethods(ctx: TenantContext) {
  authorize(ctx, "business.update");
  return withTenant(ctx.tenantId, (tx) => tx.shippingMethod.findMany({ where: { tenantId: ctx.tenantId }, orderBy: [{ position: "asc" }, { name: "asc" }] }));
}

export async function createShippingMethod(ctx: TenantContext, input: ShippingMethodInput, meta: RequestMeta) {
  authorize(ctx, "business.update");
  return withTenant(ctx.tenantId, async (tx) => {
    const m = await tx.shippingMethod.create({ data: { tenantId: ctx.tenantId, ...input } });
    await recordAudit(tx, audit(ctx, "shipping_method.created", "shipping_method", m.id, { name: m.name }, meta));
    return m;
  });
}

export async function updateShippingMethod(ctx: TenantContext, id: string, input: ShippingMethodInput, meta: RequestMeta) {
  authorize(ctx, "business.update");
  return withTenant(ctx.tenantId, async (tx) => {
    const found = await tx.shippingMethod.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true } });
    if (!found) throw notFound("Metode pengiriman");
    const m = await tx.shippingMethod.update({ where: { id }, data: input });
    await recordAudit(tx, audit(ctx, "shipping_method.updated", "shipping_method", id, { name: m.name }, meta));
    return m;
  });
}

/** Orders keep their own snapshot, so deleting a method never changes history. */
export async function deleteShippingMethod(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "business.update");
  await withTenant(ctx.tenantId, async (tx) => {
    const { count } = await tx.shippingMethod.deleteMany({ where: { id, tenantId: ctx.tenantId } });
    if (count === 0) throw notFound("Metode pengiriman");
    await recordAudit(tx, audit(ctx, "shipping_method.deleted", "shipping_method", id, {}, meta));
  });
}

// ─── Payment credentials ────────────────────────────────────────────────────

const aadFor = (tenantId: string, provider: PaymentProvider) => `payment-credential:${tenantId}:${provider}`;

export async function savePaymentCredential(ctx: TenantContext, input: PaymentCredentialInput, meta: RequestMeta) {
  authorize(ctx, "payments.manage");
  const secrets: Record<string, string> = { ...input.secrets };
  const primary = secrets[PROVIDER_SECRETS[input.provider][0]] ?? "";
  const enc = encryptSecret(JSON.stringify(secrets), aadFor(ctx.tenantId, input.provider));
  const data = { mode: input.mode, ciphertext: new Uint8Array(enc.ciphertext), iv: new Uint8Array(enc.iv), authTag: new Uint8Array(enc.authTag), keyVersion: enc.keyVersion, hint: primary.slice(-4) };
  await withTenant(ctx.tenantId, async (tx) => {
    await assertFeature(tx, ctx.tenantId, "onlinePayments");
    await tx.paymentCredential.upsert({
      where: { tenantId_provider: { tenantId: ctx.tenantId, provider: input.provider } },
      create: { tenantId: ctx.tenantId, provider: input.provider, ...data },
      update: data,
    });
    // Secrets are never written to the audit log.
    await recordAudit(tx, audit(ctx, "payment_credential.saved", "payment_credential", ctx.tenantId, { provider: input.provider, mode: input.mode }, meta));
  });
}

export async function deletePaymentCredential(ctx: TenantContext, provider: PaymentProvider, meta: RequestMeta) {
  authorize(ctx, "payments.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const settings = await tx.commerceSettings.findUnique({ where: { tenantId: ctx.tenantId }, select: { onlineProvider: true } });
    if (settings?.onlineProvider === provider) {
      throw new AppError("CONFLICT", "Penyedia ini sedang dipakai untuk pembayaran online. Nonaktifkan dulu di pengaturan penjualan.");
    }
    const { count } = await tx.paymentCredential.deleteMany({ where: { tenantId: ctx.tenantId, provider } });
    if (count === 0) throw notFound("Kunci API");
    await recordAudit(tx, audit(ctx, "payment_credential.deleted", "payment_credential", ctx.tenantId, { provider }, meta));
  });
}

/** Decrypts the tenant's credentials and returns a gateway, or null if none are stored. */
export async function loadGateway(tx: TenantTx, tenantId: string, provider: PaymentProvider): Promise<{ gateway: PaymentGateway; mode: "SANDBOX" | "PRODUCTION" } | null> {
  const c = await tx.paymentCredential.findUnique({ where: { tenantId_provider: { tenantId, provider } } });
  if (!c) return null;
  const json: unknown = JSON.parse(
    decryptSecret({ ciphertext: Buffer.from(c.ciphertext), iv: Buffer.from(c.iv), authTag: Buffer.from(c.authTag), keyVersion: c.keyVersion }, aadFor(tenantId, provider)),
  );
  const secrets: Record<string, string> = {};
  if (json && typeof json === "object") for (const [k, v] of Object.entries(json)) if (typeof v === "string") secrets[k] = v;
  return { gateway: gatewayFor(provider, { mode: c.mode, secrets }), mode: c.mode };
}

function audit(ctx: TenantContext, action: string, entityType: string, entityId: string, metadata: Record<string, string | number | boolean | null>, meta: RequestMeta) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType, entityId, metadata, meta };
}
