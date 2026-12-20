import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { disconnectDb } from "@/server/db/clients";
import { withTenant } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { createProduct, deleteProduct, getProduct, updateProduct } from "@/server/modules/catalog/product.service";
import { productInputSchema, type ProductInput } from "@/server/modules/catalog/schemas";
import { getCount, postCount, saveCountLines, startCount } from "@/server/modules/inventory/count.service";
import { lockBalance, releaseReservation, reserveStock } from "@/server/modules/inventory/ledger";
import {
  createPurchaseOrder,
  receivePurchaseOrder,
  setPurchaseOrderStatus,
  getPurchaseOrder,
} from "@/server/modules/inventory/purchase-order.service";
import { expireDueReservations } from "@/server/modules/inventory/reservation-expiry";
import { adjustStock, createTransfer, listMovements } from "@/server/modules/inventory/stock.service";
import { createSupplier, deleteSupplier } from "@/server/modules/inventory/supplier.service";
import { createWarehouse, updateWarehouse } from "@/server/modules/inventory/warehouse.service";
import { addMember } from "@/server/modules/tenancy/member.service";
import { contextFor, createTenantWithOwner, createUser, meta, uniq } from "./support/fixtures";

type Tenant = Awaited<ReturnType<typeof createTenantWithOwner>>;

const tracked = (name: string): ProductInput =>
  productInputSchema.parse({
    type: "PHYSICAL",
    status: "PUBLISHED",
    name,
    trackInventory: true,
    variants: [{ title: "", sku: null, price: 10000 }],
  });

async function caught(promise: Promise<unknown>) {
  return promise.then(
    () => null,
    (e: unknown) => e,
  );
}

async function expectAppError(promise: Promise<unknown>, code: AppError["code"]) {
  const error = await caught(promise);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

async function balance(t: Tenant, warehouseId: string, variantId: string) {
  const b = await withTenant(t.tenant.id, (tx) =>
    tx.inventoryBalance.findUnique({
      where: { tenantId_warehouseId_variantId: { tenantId: t.tenant.id, warehouseId, variantId } },
    }),
  );
  return { onHand: b?.onHand ?? 0, reserved: b?.reserved ?? 0 };
}

const warehouse = (code: string, extra: Partial<{ isDefault: boolean; isActive: boolean }> = {}) => ({
  code,
  name: `Gudang ${code}`,
  addressLine: null,
  city: null,
  isDefault: false,
  isActive: true,
  ...extra,
});

describe("inventory ledger", () => {
  let t: Tenant;
  let main: string;
  let branch: string;
  let variantId: string;
  let productId: string;

  beforeAll(async () => {
    t = await createTenantWithOwner("stok");
    main = (await createWarehouse(t.ctx, warehouse("UTAMA"), meta)).id;
    branch = (await createWarehouse(t.ctx, warehouse("CABANG"), meta)).id;
    productId = (await createProduct(t.ctx, tracked("Beras 5 kg"), meta)).id;
    variantId = (await getProduct(t.ctx, productId)).variants[0].id;
  });
  afterAll(disconnectDb);

  it("makes the first warehouse the default", async () => {
    const rows = await withTenant(t.tenant.id, (tx) => tx.warehouse.findMany({ where: { tenantId: t.tenant.id } }));
    expect(rows.find((w) => w.id === main)?.isDefault).toBe(true);
    expect(rows.find((w) => w.id === branch)?.isDefault).toBe(false);
  });

  it("applies adjustments and records them in the ledger", async () => {
    await adjustStock(t.ctx, { warehouseId: main, variantId, quantity: 20, reason: "Stok awal" }, meta);
    expect(await balance(t, main, variantId)).toEqual({ onHand: 20, reserved: 0 });
    const { rows } = await listMovements(t.ctx, { page: 1, variantId });
    expect(rows[0]).toMatchObject({ kind: "ADJUSTMENT", quantity: 20, onHandAfter: 20 });
  });

  it("never lets on-hand go negative", async () => {
    await expectAppError(
      adjustStock(t.ctx, { warehouseId: main, variantId, quantity: -21, reason: "Rusak" }, meta),
      "INSUFFICIENT_STOCK",
    );
    expect((await balance(t, main, variantId)).onHand).toBe(20);
  });

  it("transfers atomically between warehouses", async () => {
    await createTransfer(t.ctx, { fromWarehouseId: main, toWarehouseId: branch, note: null, lines: [{ variantId, quantity: 5 }] }, meta);
    expect((await balance(t, main, variantId)).onHand).toBe(15);
    expect((await balance(t, branch, variantId)).onHand).toBe(5);

    // Too much: neither side changes.
    await expectAppError(
      createTransfer(t.ctx, { fromWarehouseId: branch, toWarehouseId: main, note: null, lines: [{ variantId, quantity: 6 }] }, meta),
      "INSUFFICIENT_STOCK",
    );
    expect((await balance(t, main, variantId)).onHand).toBe(15);
    expect((await balance(t, branch, variantId)).onHand).toBe(5);
  });

  it("concurrent reservations cannot oversell", async () => {
    // 15 on hand in main; 10 parallel attempts to reserve 2 each → at most 7 succeed.
    const attempts = Array.from({ length: 10 }, () =>
      withTenant(t.tenant.id, (tx) =>
        reserveStock(tx, t.tenant.id, {
          warehouseId: main,
          variantId,
          quantity: 2,
          referenceType: "test",
          referenceId: randomUUID(),
          expiresAt: new Date(Date.now() + 60_000),
        }),
      ).then(
        () => "ok" as const,
        (e: unknown) => (e instanceof AppError && e.code === "INSUFFICIENT_STOCK" ? ("short" as const) : Promise.reject(e)),
      ),
    );
    const results = await Promise.all(attempts);
    expect(results.filter((r) => r === "ok")).toHaveLength(7);
    expect(await balance(t, main, variantId)).toEqual({ onHand: 15, reserved: 14 });
  });

  it("refuses adjustments that would eat into reserved stock", async () => {
    await expectAppError(
      adjustStock(t.ctx, { warehouseId: main, variantId, quantity: -2, reason: "Hilang" }, meta),
      "INSUFFICIENT_STOCK",
    );
  });

  it("expiry releases due reservations exactly once", async () => {
    const id = await withTenant(t.tenant.id, (tx) =>
      reserveStock(tx, t.tenant.id, {
        warehouseId: branch,
        variantId,
        quantity: 3,
        referenceType: "test",
        referenceId: randomUUID(),
        expiresAt: new Date(Date.now() - 1000),
      }),
    );
    expect((await balance(t, branch, variantId)).reserved).toBe(3);
    expect(await expireDueReservations(new Date())).toBeGreaterThanOrEqual(1);
    expect((await balance(t, branch, variantId)).reserved).toBe(0);
    // Idempotent.
    expect(await withTenant(t.tenant.id, (tx) => releaseReservation(tx, t.tenant.id, id))).toBe(false);
    const r = await withTenant(t.tenant.id, (tx) => tx.stockReservation.findUniqueOrThrow({ where: { id } }));
    expect(r.status).toBe("EXPIRED");
  });

  it("blocks deleting a product, or turning off tracking, while stock is held", async () => {
    await expectAppError(deleteProduct(t.ctx, productId, meta), "CONFLICT");
    const p = await getProduct(t.ctx, productId);
    await expectAppError(updateProduct(t.ctx, productId, { ...tracked(p.name), variants: p.variants, trackInventory: false }, meta), "CONFLICT");
  });

  it("blocks deactivating a warehouse that holds stock", async () => {
    await expectAppError(updateWarehouse(t.ctx, branch, warehouse("CABANG", { isActive: false }), meta), "CONFLICT");
  });

  it("stock movements are append-only, even for the database owner role used by the app", async () => {
    const error = await caught(
      withTenant(t.tenant.id, (tx) => tx.stockMovement.updateMany({ where: { tenantId: t.tenant.id }, data: { quantity: 999 } })),
    );
    expect(error).toBeTruthy();
    // The owner connection (migrations) is blocked by the trigger too.
    const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.TEST_OWNER_DATABASE_URL! }) });
    try {
      await expect(owner.$executeRawUnsafe(`DELETE FROM stock_movements WHERE tenant_id = '${t.tenant.id}'`)).rejects.toThrow();
    } finally {
      await owner.$disconnect();
    }
  });

  it("does not let another tenant touch this tenant's stock", async () => {
    const other = await createTenantWithOwner("stok-lain");
    await createWarehouse(other.ctx, warehouse("X"), meta);
    await expectAppError(
      adjustStock(other.ctx, { warehouseId: main, variantId, quantity: 5, reason: "Coba" }, meta),
      "NOT_FOUND",
    );
    // Even a raw lock attempt inside the other tenant's transaction cannot create a row for our ids.
    const error = await caught(withTenant(other.tenant.id, (tx) => lockBalance(tx, other.tenant.id, main, variantId)));
    expect(error).toBeTruthy();
  });

  it("enforces inventory permissions", async () => {
    const viewer = await createUser("Pengamat Stok");
    await addMember(t.ctx, { email: viewer.email, role: "STAFF", permissions: ["inventory.view"] }, meta);
    const ctx = await contextFor(viewer.id, t.tenant.id);
    await expectAppError(adjustStock(ctx, { warehouseId: main, variantId, quantity: 1, reason: "x" }, meta), "FORBIDDEN");
    await expectAppError(
      createTransfer(ctx, { fromWarehouseId: main, toWarehouseId: branch, note: null, lines: [{ variantId, quantity: 1 }] }, meta),
      "FORBIDDEN",
    );
  });
});

describe("stock count (opname)", () => {
  it("posts the difference against on-hand at posting time", async () => {
    const t = await createTenantWithOwner("opname");
    const wh = (await createWarehouse(t.ctx, warehouse("G1"), meta)).id;
    const pid = (await createProduct(t.ctx, tracked("Gula 1 kg"), meta)).id;
    const vid = (await getProduct(t.ctx, pid)).variants[0].id;
    await adjustStock(t.ctx, { warehouseId: wh, variantId: vid, quantity: 10, reason: "Awal" }, meta);

    const count = await startCount(t.ctx, { warehouseId: wh, note: null }, meta);
    expect((await getCount(t.ctx, count.id)).lines[0].expectedOnHand).toBe(10);

    // A sale-like movement happens while counting.
    await adjustStock(t.ctx, { warehouseId: wh, variantId: vid, quantity: -2, reason: "Terjual" }, meta);
    await saveCountLines(t.ctx, count.id, { lines: [{ variantId: vid, countedQuantity: 7 }] });
    await postCount(t.ctx, count.id, meta);

    expect((await balance(t, wh, vid)).onHand).toBe(7);
    const posted = await getCount(t.ctx, count.id);
    expect(posted.status).toBe("POSTED");
    expect(posted.lines[0].postedDelta).toBe(-1);
    await expectAppError(postCount(t.ctx, count.id, meta), "CONFLICT");
  });
});

describe("purchasing", () => {
  it("receives goods partially then fully into the PO warehouse", async () => {
    const t = await createTenantWithOwner("beli");
    const wh = (await createWarehouse(t.ctx, warehouse("G1"), meta)).id;
    const pid = (await createProduct(t.ctx, tracked(`Minyak ${uniq()}`), meta)).id;
    const vid = (await getProduct(t.ctx, pid)).variants[0].id;
    const supplier = await createSupplier(
      t.ctx,
      { name: "CV Sumber Rejeki", contactName: null, phone: null, email: null, address: null, notes: null, isActive: true },
      meta,
    );
    const po = await createPurchaseOrder(
      t.ctx,
      { supplierId: supplier.id, warehouseId: wh, expectedAt: null, note: null, lines: [{ variantId: vid, quantityOrdered: 10, unitCost: 15000 }] },
      meta,
    );
    expect(po.number).toBe("PO-000001");

    const lineId = (await getPurchaseOrder(t.ctx, po.id)).lines[0].id;
    // Cannot receive before ordering.
    await expectAppError(receivePurchaseOrder(t.ctx, po.id, { lines: [{ lineId, quantity: 1 }] }, meta), "CONFLICT");
    await setPurchaseOrderStatus(t.ctx, po.id, "ORDERED", meta);

    expect((await receivePurchaseOrder(t.ctx, po.id, { lines: [{ lineId, quantity: 4 }] }, meta)).status).toBe("PARTIALLY_RECEIVED");
    await expectAppError(receivePurchaseOrder(t.ctx, po.id, { lines: [{ lineId, quantity: 7 }] }, meta), "VALIDATION_FAILED");
    expect((await receivePurchaseOrder(t.ctx, po.id, { lines: [{ lineId, quantity: 6 }] }, meta)).status).toBe("RECEIVED");
    expect((await balance(t, wh, vid)).onHand).toBe(10);

    const receipts = await listMovements(t.ctx, { page: 1, variantId: vid });
    expect(receipts.rows.filter((m) => m.kind === "RECEIPT").map((m) => m.quantity).sort()).toEqual([4, 6]);

    // Received orders can no longer be cancelled; suppliers with history cannot be deleted.
    await expectAppError(setPurchaseOrderStatus(t.ctx, po.id, "CANCELLED", meta), "CONFLICT");
    await expectAppError(deleteSupplier(t.ctx, supplier.id, meta), "CONFLICT");
  });
});
