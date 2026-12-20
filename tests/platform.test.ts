import { afterAll, describe, expect, it } from "vitest";
import { disconnectDb, systemDb } from "@/server/db/clients";
import { AppError } from "@/server/errors";
import { createProduct, getProduct } from "@/server/modules/catalog/product.service";
import { productInputSchema } from "@/server/modules/catalog/schemas";
import { placeOrder } from "@/server/modules/commerce/checkout.service";
import { cancelOrder, completeOrder, confirmOrder, markOrderPaid } from "@/server/modules/commerce/order.service";
import { checkoutSchema, shippingMethodSchema } from "@/server/modules/commerce/schemas";
import { createShippingMethod, savePaymentCredential, updateCommerceSettings } from "@/server/modules/commerce/settings.service";
import { deleteOwnAccount } from "@/server/modules/identity/account.service";
import { login } from "@/server/modules/identity/auth.service";
import { adjustStock } from "@/server/modules/inventory/stock.service";
import { createWarehouse } from "@/server/modules/inventory/warehouse.service";
import { loadAdminContext, type AdminContext } from "@/server/modules/platform/admin-context";
import { listAuditEvents } from "@/server/modules/platform/audit-log.service";
import { checkReadiness } from "@/server/modules/platform/health";
import { lastFinished, purgeExpiredAuthData, runJob } from "@/server/modules/platform/jobs";
import { createPlan, listPlans, updatePlan } from "@/server/modules/platform/plans.service";
import { purgeTenant } from "@/server/modules/platform/purge.service";
import { changeTenantPlan, getTenantDetail, listTenants, reactivateTenant, suspendTenant } from "@/server/modules/platform/tenants.service";
import { getPlatformUsage } from "@/server/modules/platform/usage.service";
import { listUsers, setUserStatus } from "@/server/modules/platform/users.service";
import { LOW_STOCK_THRESHOLD, getBusinessOverview } from "@/server/modules/reports/dashboard.service";
import { routeStorefrontRequest } from "@/server/modules/storefront/router";
import { addMember, updateMember } from "@/server/modules/tenancy/member.service";
import { resolveTenantContext } from "@/server/modules/tenancy/tenant-context";
import { publishWebsite } from "@/server/modules/website/website.service";
import { contextFor, createTenantWithOwner, createUser, meta, uniq } from "./support/fixtures";

async function errorOf(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

async function makeAdmin(role: "SUPER_ADMIN" | "SUPPORT"): Promise<AdminContext> {
  const u = await createUser(`Admin ${role}`);
  await systemDb().platformAdmin.create({ data: { userId: u.id, role } });
  const admin = await loadAdminContext(u.id);
  if (!admin) throw new Error("admin not loaded");
  return admin;
}

const hostOf = async (tenantId: string) =>
  (await systemDb().tenantDomain.findFirstOrThrow({ where: { tenantId, isPrimary: true }, select: { hostname: true } })).hostname;

const limitedPlan = (overrides: Record<string, unknown>) =>
  systemDb().plan.create({
    data: {
      code: `uji-${uniq()}`,
      name: "Paket uji",
      priceMonthly: 0,
      entitlements: { maxProducts: null, maxStaff: null, maxWarehouses: null, customDomain: true, onlinePayments: true, ...overrides },
    },
  });

afterAll(disconnectDb);

describe("platform admin access", () => {
  it("only platform_admins rows get an admin context; SUPPORT can view but not change", async () => {
    const plain = await createUser("Biasa");
    expect(await loadAdminContext(plain.id)).toBeNull();

    const support = await makeAdmin("SUPPORT");
    const t = await createTenantWithOwner("dukungan");
    expect((await listTenants(support, { page: 1, q: t.tenant.slug })).rows.map((r) => r.id)).toEqual([t.tenant.id]);
    expect((await getTenantDetail(support, t.tenant.id)).slug).toBe(t.tenant.slug);
    await getPlatformUsage(support);

    for (const call of [
      suspendTenant(support, t.tenant.id, "uji", meta),
      reactivateTenant(support, t.tenant.id, meta),
      purgeTenant(support, t.tenant.id, t.tenant.slug, meta),
      setUserStatus(support, plain.id, "DISABLED", "uji", meta),
      createPlan(support, { code: `x-${uniq()}`, name: "X", priceMonthly: 0, isActive: true, entitlements: { maxProducts: null, maxStaff: null, maxWarehouses: null, customDomain: false, onlinePayments: false } }, meta),
    ]) {
      expect((await errorOf(call)).code).toBe("FORBIDDEN");
    }
    expect((await systemDb().tenant.findUniqueOrThrow({ where: { id: t.tenant.id } })).status).toBe("ACTIVE");
  });
});

describe("suspend and reactivate", () => {
  it("closes the storefront and the dashboard, keeps the data, and records who did it", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    const t = await createTenantWithOwner("tangguh");
    await publishWebsite(t.ctx, meta);
    const host = await hostOf(t.tenant.id);
    expect((await routeStorefrontRequest(host, "/", "")).kind).toBe("rewrite");

    await suspendTenant(admin, t.tenant.id, "Laporan penipuan", meta);
    expect(await routeStorefrontRequest(host, "/", "")).toEqual({ kind: "not-found", tenantId: null });
    expect(await errorOf(resolveTenantContext(t.owner.id, { id: t.tenant.id }))).toBeInstanceOf(AppError);
    expect((await errorOf(suspendTenant(admin, t.tenant.id, "lagi", meta))).code).toBe("CONFLICT");
    expect((await getTenantDetail(admin, t.tenant.id)).status).toBe("SUSPENDED");

    await reactivateTenant(admin, t.tenant.id, meta);
    expect((await routeStorefrontRequest(host, "/", "")).kind).toBe("rewrite");
    expect((await resolveTenantContext(t.owner.id, { id: t.tenant.id })).tenantId).toBe(t.tenant.id);

    const events = await listAuditEvents(admin, { page: 1, tenantId: t.tenant.id, action: "tenant.", actorType: "PLATFORM_ADMIN" });
    expect(events.rows.map((e) => [e.action, e.actorType, e.actorEmail])).toEqual([
      ["tenant.reactivated", "PLATFORM_ADMIN", admin.email],
      ["tenant.suspended", "PLATFORM_ADMIN", admin.email],
    ]);
  });

  it("disabling a user revokes their sessions; admins cannot disable themselves", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    const u = await createUser("Diblokir");
    await setUserStatus(admin, u.id, "DISABLED", "Spam", meta);
    const sessions = await systemDb().authSession.findMany({ where: { userId: u.id }, select: { revokedAt: true } });
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((s) => s.revokedAt !== null)).toBe(true);
    expect(await errorOf(login({ email: u.email, password: "kata-sandi-yang-kuat" }, meta))).toBeInstanceOf(AppError);
    expect((await listUsers(admin, { page: 1, q: u.email })).rows[0].status).toBe("DISABLED");
    expect((await errorOf(setUserStatus(admin, admin.userId, "DISABLED", "x", meta))).code).not.toBe(undefined);
  });
});

describe("plans and entitlements", () => {
  it("enforces maxStaff, onlinePayments and the default plan rules", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    const t = await createTenantWithOwner("paket");
    const plan = await limitedPlan({ maxStaff: 1, onlinePayments: false });
    await changeTenantPlan(admin, t.tenant.id, plan.id, meta);
    expect((await getTenantDetail(admin, t.tenant.id)).plan?.id).toBe(plan.id);

    const a = await createUser("Staf A");
    const b = await createUser("Staf B");
    await addMember(t.ctx, { email: a.email, role: "STAFF", permissions: [] }, meta);
    const limit = await errorOf(addMember(t.ctx, { email: b.email, role: "STAFF", permissions: [] }, meta));
    expect(limit.details).toMatchObject({ reason: "PLAN_LIMIT" });

    const pay = await errorOf(savePaymentCredential(t.ctx, { provider: "MIDTRANS", mode: "SANDBOX", secrets: { serverKey: "SB-Mid-server-x" } }, meta));
    expect(pay.details).toMatchObject({ reason: "PLAN_FEATURE" });
    const settings = { checkoutEnabled: false, whatsappEnabled: false, whatsappHoldHours: 24, paymentWindowMinutes: 60, checkoutNote: null };
    expect((await errorOf(updateCommerceSettings(t.ctx, { ...settings, onlineProvider: "MIDTRANS" }, meta))).details).toMatchObject({ reason: "PLAN_FEATURE" });
    await updateCommerceSettings(t.ctx, { ...settings, onlineProvider: null }, meta);

    const plans = await listPlans(admin);
    const free = plans.find((p) => p.isDefault)!;
    expect((await errorOf(updatePlan(admin, free.id, { name: free.name, priceMonthly: 0, isActive: false, entitlements: free.entitlements! }, meta))).code).toBe("CONFLICT");
    const inactive = await limitedPlan({});
    await systemDb().plan.update({ where: { id: inactive.id }, data: { isActive: false } });
    expect((await errorOf(changeTenantPlan(admin, t.tenant.id, inactive.id, meta))).code).toBe("CONFLICT");
    const dup = await errorOf(
      createPlan(admin, { code: plan.code, name: "Dup", priceMonthly: 0, isActive: true, entitlements: { maxProducts: null, maxStaff: null, maxWarehouses: null, customDomain: false, onlinePayments: false } }, meta),
    );
    expect(dup.code).toBe("CONFLICT");
  });
});

describe("tenant purge", () => {
  it("requires suspension and the exact slug, deletes every tenant row including append-only ledgers, and leaves other tenants alone", async () => {
    const admin = await makeAdmin("SUPER_ADMIN");
    const doomed = await shop("hapus");
    const other = await shop("tetap");
    const placed = await placeOrder(doomed.tenant.id, order(doomed));
    const o = await systemDb().order.findUniqueOrThrow({ where: { tenantId_number: { tenantId: doomed.tenant.id, number: placed.number } } });
    await confirmOrder(doomed.ctx, o.id, meta);

    expect((await errorOf(purgeTenant(admin, doomed.tenant.id, doomed.tenant.slug, meta))).code).toBe("CONFLICT");
    await suspendTenant(admin, doomed.tenant.id, "Permintaan pemilik", meta);
    expect((await errorOf(purgeTenant(admin, doomed.tenant.id, "salah", meta))).code).toBe("VALIDATION_FAILED");

    const otherBefore = await systemDb().stockMovement.count({ where: { tenantId: other.tenant.id } });
    const result = await purgeTenant(admin, doomed.tenant.id, doomed.tenant.slug, meta);
    expect(result.rows).toBeGreaterThan(0);

    const db = systemDb();
    expect(await db.tenant.findUnique({ where: { id: doomed.tenant.id } })).toBeNull();
    for (const count of [
      db.stockMovement.count({ where: { tenantId: doomed.tenant.id } }),
      db.orderEvent.count({ where: { tenantId: doomed.tenant.id } }),
      db.order.count({ where: { tenantId: doomed.tenant.id } }),
      db.product.count({ where: { tenantId: doomed.tenant.id } }),
      db.tenantDomain.count({ where: { tenantId: doomed.tenant.id } }),
      db.tenantMember.count({ where: { tenantId: doomed.tenant.id } }),
    ]) {
      expect(await count).toBe(0);
    }
    // The owner's account survives (it may belong to other businesses).
    expect(await db.user.findUnique({ where: { id: doomed.owner.id }, select: { id: true } })).not.toBeNull();
    // The audit trail of the business and of the purge is kept.
    expect(await db.auditLog.count({ where: { tenantId: doomed.tenant.id, action: "tenant.purged" } })).toBe(1);
    expect(await db.stockMovement.count({ where: { tenantId: other.tenant.id } })).toBe(otherBefore);
    expect(await db.tenant.findUnique({ where: { id: other.tenant.id }, select: { status: true } })).toEqual({ status: "ACTIVE" });
    // Append-only protection is still on outside a purge.
    await expect(db.stockMovement.deleteMany({ where: { tenantId: other.tenant.id } })).rejects.toThrow();
  });
});

describe("account deletion", () => {
  it("refuses the sole owner and wrong passwords, deletes a staff account and keeps its audit trail", async () => {
    const t = await createTenantWithOwner("akun");
    expect((await errorOf(deleteOwnAccount(t.owner.id, "kata-sandi-yang-kuat", meta))).details).toMatchObject({ reason: "SOLE_OWNER" });

    const staff = await createUser("Staf Pergi");
    const member = await addMember(t.ctx, { email: staff.email, role: "STAFF", permissions: [] }, meta);
    expect((await errorOf(deleteOwnAccount(staff.id, "salah-sandi", meta))).code).toBe("VALIDATION_FAILED");
    await deleteOwnAccount(staff.id, "kata-sandi-yang-kuat", meta);
    const db = systemDb();
    expect(await db.user.findUnique({ where: { id: staff.id } })).toBeNull();
    expect(await db.authSession.count({ where: { userId: staff.id } })).toBe(0);
    expect(await db.tenantMember.count({ where: { id: member.id } })).toBe(0);
    expect(await db.auditLog.count({ where: { tenantId: t.tenant.id, action: "member.account_deleted", entityId: member.id } })).toBe(1);

    // With a second owner, the first can leave.
    const co = await createUser("Pemilik Kedua");
    const coMember = await addMember(t.ctx, { email: co.email, role: "ADMIN", permissions: [] }, meta);
    await updateMember(t.ctx, coMember.id, { role: "OWNER", permissions: [] }, meta);
    await deleteOwnAccount(t.owner.id, "kata-sandi-yang-kuat", meta);
    expect((await contextFor(co.id, t.tenant.id)).role).toBe("OWNER");
  });
});

describe("business overview (tenant analytics)", () => {
  it("counts only real orders: paid sales exclude unpaid and cancelled ones; low stock and best sellers follow the ledger", async () => {
    const s = await shop("analitik", LOW_STOCK_THRESHOLD + 3);
    const empty = await getBusinessOverview(s.ctx);
    expect(empty.current).toEqual({ orders: 0, paidOrders: 0, paidSales: 0 });
    expect(empty.recentOrders).toEqual([]);

    const paid = await placeOrder(s.tenant.id, order(s, 2));
    const paidId = await orderId(s, paid.number);
    await confirmOrder(s.ctx, paidId, meta);
    await markOrderPaid(s.ctx, paidId, meta);
    await completeOrder(s.ctx, paidId, meta);
    const cancelled = await placeOrder(s.tenant.id, order(s, 1));
    await cancelOrder(s.ctx, await orderId(s, cancelled.number), { reason: "Batal", restock: true }, meta);
    await placeOrder(s.tenant.id, order(s, 1));

    const o = await getBusinessOverview(s.ctx);
    expect(o.current).toEqual({ orders: 3, paidOrders: 1, paidSales: 20000 });
    expect(o.previous).toEqual({ orders: 0, paidOrders: 0, paidSales: 0 });
    expect(o.openOrders.pending).toBe(1);
    expect(o.recentOrders).toHaveLength(3);
    expect(o.bestSellers).toEqual([{ productName: "Kopi Bubuk", variantTitle: "250 g", quantity: 3, sales: 30000 }]);
    // 8 in stock − 2 sold − 1 reserved by the pending order = 5 available.
    expect(o.lowStock?.map((l) => l.available)).toEqual([LOW_STOCK_THRESHOLD]);

    // A month later the same orders are the previous period.
    const later = await getBusinessOverview(s.ctx, new Date(Date.now() + 31 * 86_400_000));
    expect(later.current.orders).toBe(0);
    expect(later.previous).toEqual({ orders: 3, paidOrders: 1, paidSales: 20000 });

    // Staff without reports.view are refused.
    const staff = await createUser("Kasir");
    await addMember(s.ctx, { email: staff.email, role: "STAFF", permissions: ["orders.view"] }, meta);
    expect((await errorOf(getBusinessOverview(await contextFor(staff.id, s.tenant.id)))).code).toBe("FORBIDDEN");
  });
});

describe("operations: jobs, retention and readiness", () => {
  it("records job heartbeats and errors, and reports readiness", async () => {
    const name = `uji.${uniq()}`;
    await runJob(name, async () => ({ ok: 1 }));
    expect(await lastFinished(name)).toBeInstanceOf(Date);
    await expect(
      runJob(name, async () => {
        throw new Error("gagal");
      }),
    ).rejects.toThrow("gagal");
    const row = await systemDb().workerHeartbeat.findUniqueOrThrow({ where: { name } });
    expect(row.lastError).toMatch(/gagal/);

    const r = await checkReadiness();
    expect(r.checks.database.ok).toBe(true);
    expect(r.checks.storage.ok).toBe(true);
    expect(r.status).toBe("ok");
    expect(r.jobs.map((j) => j.name)).toContain("orders.expire");
  });

  it("purges sessions expired more than the retention period ago and keeps live ones", async () => {
    const u = await createUser("Retensi");
    const old = new Date(Date.now() - 40 * 86_400_000);
    const live = await systemDb().authSession.findFirstOrThrow({ where: { userId: u.id } });
    const stale = await systemDb().authSession.create({
      data: { userId: u.id, expiresAt: old, createdAt: old },
    });
    await purgeExpiredAuthData();
    expect(await systemDb().authSession.findUnique({ where: { id: stale.id } })).toBeNull();
    expect(await systemDb().authSession.findUnique({ where: { id: live.id } })).not.toBeNull();
  });
});

// ─── shop helpers ────────────────────────────────────────────────────────────

type Shop = Awaited<ReturnType<typeof createTenantWithOwner>> & { variantId: string; pickupId: string };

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
  await adjustStock(t.ctx, { warehouseId, variantId, quantity: stock, reason: "Stok awal" }, meta);
  await systemDb().businessProfile.update({ where: { tenantId: t.tenant.id }, data: { whatsappNumber: "6281234567890" } });
  await updateCommerceSettings(
    t.ctx,
    { checkoutEnabled: true, whatsappEnabled: true, onlineProvider: null, whatsappHoldHours: 24, paymentWindowMinutes: 60, checkoutNote: null },
    meta,
  );
  const pickupId = (await createShippingMethod(t.ctx, shippingMethodSchema.parse({ name: "Ambil di toko", kind: "PICKUP", fee: 0 }), meta)).id;
  return { ...t, variantId, pickupId };
}

function order(s: Shop, quantity = 2) {
  return checkoutSchema.parse({
    lines: [{ variantId: s.variantId, quantity }],
    channel: "WHATSAPP",
    customer: { name: "Budi Pembeli", phone: "0812-9999-0001", email: "" },
    shippingMethodId: s.pickupId,
    address: null,
    note: "",
    expectedTotal: 10000 * quantity,
  });
}

async function orderId(s: Shop, number: string) {
  return (await systemDb().order.findUniqueOrThrow({ where: { tenantId_number: { tenantId: s.tenant.id, number } }, select: { id: true } })).id;
}
