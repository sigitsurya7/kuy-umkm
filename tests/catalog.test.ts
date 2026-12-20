import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { disconnectDb } from "@/server/db/clients";
import { withTenant } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { createCategory, updateCategory } from "@/server/modules/catalog/category.service";
import { createProduct, deleteProduct, getProduct, listProducts, updateProduct } from "@/server/modules/catalog/product.service";
import { productInputSchema, type ProductInput } from "@/server/modules/catalog/schemas";
import { createCustomer, listCustomers } from "@/server/modules/customers/customer.service";
import { customerInputSchema } from "@/server/modules/customers/schemas";
import { uploadImage } from "@/server/modules/media/media.service";
import { addMember } from "@/server/modules/tenancy/member.service";
import { contextFor, createTenantWithOwner, createUser, meta } from "./support/fixtures";

type Tenant = Awaited<ReturnType<typeof createTenantWithOwner>>;

const product = (overrides: Partial<Record<keyof ProductInput, unknown>> = {}): ProductInput =>
  productInputSchema.parse({
    type: "PHYSICAL",
    status: "PUBLISHED",
    name: "Kopi Susu Gula Aren",
    variants: [{ title: "", sku: null, price: 18000 }],
    ...overrides,
  });

async function expectAppError(promise: Promise<unknown>, code: AppError["code"]) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("catalog", () => {
  let a: Tenant;
  let b: Tenant;

  beforeAll(async () => {
    a = await createTenantWithOwner("katalog-a");
    b = await createTenantWithOwner("katalog-b");
  });
  afterAll(disconnectDb);

  it("isolates products between tenants (read, update, delete by id)", async () => {
    const { id } = await createProduct(a.ctx, product(), meta);
    await expectAppError(getProduct(b.ctx, id), "NOT_FOUND");
    await expectAppError(updateProduct(b.ctx, id, product({ name: "Dibajak" }), meta), "NOT_FOUND");
    await expectAppError(deleteProduct(b.ctx, id, meta), "NOT_FOUND");
    const listB = await listProducts(b.ctx, { page: 1, q: "" });
    expect(listB.rows.some((r) => r.id === id)).toBe(false);
    expect((await getProduct(a.ctx, id)).name).toBe("Kopi Susu Gula Aren");
  });

  it("rejects a category belonging to another tenant", async () => {
    const cat = await createCategory(b.ctx, { name: "Minuman B", slug: null, description: null }, meta);
    await expectAppError(createProduct(a.ctx, product({ categoryId: cat.id }), meta), "VALIDATION_FAILED");
  });

  it("enforces product permissions for staff", async () => {
    const staffUser = await createUser("Staf Gudang");
    await addMember(a.ctx, { email: staffUser.email, role: "STAFF", permissions: ["products.view"] }, meta);
    const staff = await contextFor(staffUser.id, a.tenant.id);
    await expect(listProducts(staff, { page: 1, q: "" })).resolves.toBeTruthy();
    await expectAppError(createProduct(staff, product(), meta), "FORBIDDEN");
  });

  it("auto-suffixes duplicate slugs and redirects the old URL after a slug change", async () => {
    const first = await createProduct(a.ctx, product({ name: "Roti Bakar" }), meta);
    const second = await createProduct(a.ctx, product({ name: "Roti Bakar" }), meta);
    expect(first.slug).toBe("roti-bakar");
    expect(second.slug).not.toBe(first.slug);

    await updateProduct(a.ctx, first.id, product({ name: "Roti Bakar", slug: "roti-bakar-cokelat" }), meta);
    await updateProduct(a.ctx, first.id, product({ name: "Roti Bakar", slug: "roti-bakar-keju" }), meta);
    const redirects = await withTenant(a.tenant.id, (tx) =>
      tx.urlRedirect.findMany({ where: { tenantId: a.tenant.id }, orderBy: { fromPath: "asc" } }),
    );
    // Both old paths point straight at the newest one (no redirect chains).
    expect(redirects.map((r) => [r.fromPath, r.toPath])).toEqual(
      expect.arrayContaining([
        ["/produk/roti-bakar", "/produk/roti-bakar-keju"],
        ["/produk/roti-bakar-cokelat", "/produk/roti-bakar-keju"],
      ]),
    );
  });

  it("records category slug changes as redirects", async () => {
    const cat = await createCategory(a.ctx, { name: "Makanan Ringan", slug: null, description: null }, meta);
    await updateCategory(a.ctx, cat.id, { name: "Camilan", slug: "camilan", description: null }, meta);
    const r = await withTenant(a.tenant.id, (tx) =>
      tx.urlRedirect.findFirst({ where: { tenantId: a.tenant.id, fromPath: "/kategori/makanan-ringan" } }),
    );
    expect(r?.toPath).toBe("/kategori/camilan");
  });

  it("rejects a SKU already used by another active variant of the tenant (case-insensitive)", async () => {
    await createProduct(a.ctx, product({ name: "Teh", variants: [{ title: "", sku: "TEH-01", price: 8000 }] }), meta);
    await expectAppError(
      createProduct(a.ctx, product({ name: "Teh Lain", variants: [{ title: "", sku: "teh-01", price: 9000 }] }), meta),
      "CONFLICT",
    );
    // Another tenant may use the same SKU.
    await expect(
      createProduct(b.ctx, product({ name: "Teh", variants: [{ title: "", sku: "TEH-01", price: 8000 }] }), meta),
    ).resolves.toBeTruthy();
  });

  it("keeps variant ids stable across edits and deactivates removed variants", async () => {
    const { id } = await createProduct(
      a.ctx,
      product({
        name: "Kaos Polos",
        variants: [
          { title: "M", sku: "KAOS-M", price: 50000 },
          { title: "L", sku: "KAOS-L", price: 55000 },
        ],
      }),
      meta,
    );
    const before = await getProduct(a.ctx, id);
    const m = before.variants.find((v) => v.title === "M")!;
    await updateProduct(a.ctx, id, product({ name: "Kaos Polos", variants: [{ ...m, price: 52000 }] }), meta);
    const after = await getProduct(a.ctx, id);
    expect(after.variants).toHaveLength(1);
    expect(after.variants[0].id).toBe(m.id);
    expect(after.variants[0].price).toBe(52000);
    const inactive = await withTenant(a.tenant.id, (tx) =>
      tx.productVariant.count({ where: { productId: id, isActive: false } }),
    );
    expect(inactive).toBe(1);
  });

  it("soft-deletes products and frees the slug", async () => {
    const p = await createProduct(a.ctx, product({ name: "Es Teler" }), meta);
    await deleteProduct(a.ctx, p.id, meta);
    await expectAppError(getProduct(a.ctx, p.id), "NOT_FOUND");
    const again = await createProduct(a.ctx, product({ name: "Es Teler" }), meta);
    expect(again.slug).toBe("es-teler");
  });

  it("forces SERVICE products to not track inventory", () => {
    expect(product({ type: "SERVICE", trackInventory: true }).trackInventory).toBe(false);
  });
});

describe("media upload", () => {
  let t: Tenant;
  beforeAll(async () => {
    t = await createTenantWithOwner("media");
  });

  it("re-encodes a real image to WebP and stores it for the tenant", async () => {
    const png = await sharp({ create: { width: 64, height: 32, channels: 3, background: "#2a7" } }).png().toBuffer();
    const media = await uploadImage(t.ctx, new File([new Uint8Array(png)], "foto.png", { type: "image/png" }));
    expect(media.url).toMatch(new RegExp(`^/media/t/${t.tenant.id}/[0-9a-f-]{36}\\.webp$`));
    expect([media.width, media.height]).toEqual([64, 32]);
  });

  it("rejects a non-image even when it claims an image type", async () => {
    const fake = new File([new TextEncoder().encode("<script>alert(1)</script>")], "x.png", { type: "image/png" });
    await expectAppError(uploadImage(t.ctx, fake), "VALIDATION_FAILED");
  });

  it("rejects another tenant's media on a product", async () => {
    const other = await createTenantWithOwner("media-lain");
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } }).png().toBuffer();
    const foreign = await uploadImage(other.ctx, new File([new Uint8Array(png)], "a.png"));
    await expectAppError(
      createProduct(t.ctx, product({ images: [{ mediaId: foreign.id, alt: "Foto" }] }), meta),
      "VALIDATION_FAILED",
    );
  });
});

describe("customers", () => {
  let t: Tenant;
  beforeAll(async () => {
    t = await createTenantWithOwner("pelanggan");
  });

  it("normalizes phone numbers and rejects duplicates within a tenant", async () => {
    const input = customerInputSchema.parse({ name: "Budi", phone: "0812-3456-7890" });
    expect(input.phone).toBe("6281234567890");
    await createCustomer(t.ctx, input, meta);
    await expectAppError(createCustomer(t.ctx, customerInputSchema.parse({ name: "Budi 2", phone: "+62 812 3456 7890" }), meta), "CONFLICT");
    const found = await listCustomers(t.ctx, { page: 1, q: "0812345" });
    expect(found.rows.map((r) => r.name)).toEqual(["Budi"]);
  });
});
