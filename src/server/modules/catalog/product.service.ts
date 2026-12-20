import "server-only";
import type { Prisma, ProductStatus, ProductType } from "@/generated/prisma/client";
import { storefrontPaths } from "@/lib/storefront-paths";
import { isUniqueViolation } from "@/server/db/errors";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { variantsHoldingStock } from "@/server/modules/inventory/ledger";
import { assertTenantMedia, mediaUrl } from "@/server/modules/media/media.service";
import { PAGE_SIZE } from "@/server/modules/shared/schemas";
import { assertWithinPlanLimit } from "@/server/modules/subscription/limits";
import { slugify } from "@/server/modules/tenancy/hostname";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { recordPathChange, removeRedirectsTo } from "./redirects";
import type { ProductInput, ProductListQuery } from "./schemas";

export type ProductListItem = {
  id: string;
  name: string;
  slug: string;
  type: ProductType;
  status: ProductStatus;
  categoryName: string | null;
  priceMin: number;
  priceMax: number;
  variantCount: number;
  trackInventory: boolean;
  /** Sum of on_hand − reserved over all warehouses; null when not tracked. */
  available: number | null;
  thumbnailUrl: string | null;
  updatedAt: Date;
};

export type ProductDetail = Omit<ProductInput, "variants" | "images"> & {
  id: string;
  variants: (ProductInput["variants"][number] & { id: string })[];
  images: { mediaId: string; alt: string; url: string }[];
  publishedAt: Date | null;
  updatedAt: Date;
};

const live = { deletedAt: null } as const;

export async function listProducts(ctx: TenantContext, query: ProductListQuery) {
  authorize(ctx, "products.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const where: Prisma.ProductWhereInput = {
      tenantId: ctx.tenantId,
      ...live,
      ...(query.status && { status: query.status }),
      ...(query.categoryId && { categoryId: query.categoryId }),
      ...(query.q && {
        OR: [
          { name: { contains: query.q, mode: "insensitive" } },
          { variants: { some: { isActive: true, sku: { contains: query.q, mode: "insensitive" } } } },
        ],
      }),
    };
    const total = await tx.product.count({ where });
    const rows = await tx.product.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        category: { select: { name: true } },
        variants: { where: { isActive: true }, select: { id: true, price: true } },
        images: { orderBy: { position: "asc" }, take: 1, select: { media: { select: { objectKey: true } } } },
      },
    });

    const trackedVariantIds = rows.filter((p) => p.trackInventory).flatMap((p) => p.variants.map((v) => v.id));
    const balances = trackedVariantIds.length
      ? await tx.inventoryBalance.groupBy({
          by: ["variantId"],
          where: { tenantId: ctx.tenantId, variantId: { in: trackedVariantIds } },
          _sum: { onHand: true, reserved: true },
        })
      : [];
    const availableByVariant = new Map(balances.map((b) => [b.variantId, (b._sum.onHand ?? 0) - (b._sum.reserved ?? 0)]));

    const items: ProductListItem[] = rows.map((p) => {
      const prices = p.variants.map((v) => v.price);
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        type: p.type,
        status: p.status,
        categoryName: p.category?.name ?? null,
        priceMin: prices.length ? Math.min(...prices) : 0,
        priceMax: prices.length ? Math.max(...prices) : 0,
        variantCount: p.variants.length,
        trackInventory: p.trackInventory,
        available: p.trackInventory ? p.variants.reduce((sum, v) => sum + (availableByVariant.get(v.id) ?? 0), 0) : null,
        thumbnailUrl: p.images[0] ? mediaUrl(p.images[0].media.objectKey) : null,
        updatedAt: p.updatedAt,
      };
    });
    return { rows: items, total, page: query.page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
  });
}

export async function getProduct(ctx: TenantContext, id: string): Promise<ProductDetail> {
  authorize(ctx, "products.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const p = await tx.product.findFirst({
      where: { id, tenantId: ctx.tenantId, ...live },
      include: {
        variants: { where: { isActive: true }, orderBy: { position: "asc" } },
        attributes: { orderBy: { position: "asc" } },
        images: { orderBy: { position: "asc" }, include: { media: { select: { objectKey: true } } } },
      },
    });
    if (!p) throw notFound("Produk");
    return {
      id: p.id,
      type: p.type,
      status: p.status,
      name: p.name,
      slug: p.slug,
      summary: p.summary,
      description: p.description,
      categoryId: p.categoryId,
      trackInventory: p.trackInventory,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      variants: p.variants.map((v) => ({
        id: v.id,
        title: v.title,
        sku: v.sku,
        price: v.price,
        compareAtPrice: v.compareAtPrice,
        weightGrams: v.weightGrams,
      })),
      attributes: p.attributes.map((a) => ({ name: a.name, value: a.value })),
      images: p.images.map((i) => ({ mediaId: i.mediaId, alt: i.alt, url: mediaUrl(i.media.objectKey) })),
      publishedAt: p.publishedAt,
      updatedAt: p.updatedAt,
    };
  });
}

async function assertCategory(tx: TenantTx, tenantId: string, categoryId: string | null) {
  if (!categoryId) return;
  const found = await tx.productCategory.count({ where: { tenantId, id: categoryId } });
  if (!found) throw new AppError("VALIDATION_FAILED", "Kategori tidak ditemukan.", { field: "categoryId" });
}

/** Explicit slug must be free; a generated one gets a numeric suffix if taken. */
async function resolveSlug(tx: TenantTx, tenantId: string, input: ProductInput, excludeId?: string): Promise<string> {
  const taken = async (slug: string) =>
    (await tx.product.count({ where: { tenantId, slug, ...live, ...(excludeId && { id: { not: excludeId } }) } })) > 0;

  if (input.slug) {
    if (await taken(input.slug)) throw conflict("Alamat produk sudah dipakai produk lain.", { field: "slug" });
    return input.slug;
  }
  const base = slugify(input.name) || "produk";
  for (let n = 1; n < 100; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!(await taken(candidate))) return candidate;
  }
  throw conflict("Tidak dapat membuat alamat produk otomatis. Isi alamat secara manual.", { field: "slug" });
}

function nestedChildren(input: ProductInput) {
  return {
    attributes: { create: input.attributes.map((a, position) => ({ name: a.name, value: a.value, position })) },
    images: { create: input.images.map((i, position) => ({ mediaId: i.mediaId, alt: i.alt, position })) },
  };
}

function mapWriteError(error: unknown): never {
  if (isUniqueViolation(error)) {
    // Identify the violated index (product_variants_tenant_sku_active vs. products_tenant_slug_live).
    const info = JSON.stringify((error as { meta?: unknown }).meta ?? {}) + String((error as Error).message);
    if (info.includes("sku")) {
      throw conflict("SKU sudah dipakai varian lain.", { field: "variants" });
    }
    throw conflict("Alamat produk sudah dipakai produk lain.", { field: "slug" });
  }
  throw error;
}

export async function createProduct(ctx: TenantContext, input: ProductInput, meta: RequestMeta): Promise<{ id: string; slug: string }> {
  authorize(ctx, "products.create");
  try {
    return await withTenant(ctx.tenantId, async (tx) => {
      const count = await tx.product.count({ where: { tenantId: ctx.tenantId, ...live } });
      await assertWithinPlanLimit(tx, ctx.tenantId, "maxProducts", count, "jumlah produk");
      await assertCategory(tx, ctx.tenantId, input.categoryId);
      await assertTenantMedia(tx, ctx.tenantId, input.images.map((i) => i.mediaId));
      const slug = await resolveSlug(tx, ctx.tenantId, input);

      const product = await tx.product.create({
        data: {
          tenantId: ctx.tenantId,
          type: input.type,
          status: input.status,
          name: input.name,
          slug,
          summary: input.summary,
          description: input.description,
          categoryId: input.categoryId,
          trackInventory: input.trackInventory,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
          publishedAt: input.status === "PUBLISHED" ? new Date() : null,
          variants: {
            create: input.variants.map((v, position) => ({
              title: v.title,
              sku: v.sku,
              price: v.price,
              compareAtPrice: v.compareAtPrice,
              weightGrams: v.weightGrams,
              position,
            })),
          },
          ...nestedChildren(input),
        },
      });
      await recordAudit(tx, audit(ctx, "product.created", product.id, { slug, status: input.status }, meta));
      return { id: product.id, slug };
    });
  } catch (error) {
    mapWriteError(error);
  }
}

export async function updateProduct(ctx: TenantContext, id: string, input: ProductInput, meta: RequestMeta) {
  authorize(ctx, "products.update");
  try {
    return await withTenant(ctx.tenantId, async (tx) => {
      const before = await tx.product.findFirst({
        where: { id, tenantId: ctx.tenantId, ...live },
        include: { variants: { where: { isActive: true }, select: { id: true } } },
      });
      if (!before) throw notFound("Produk");
      await assertCategory(tx, ctx.tenantId, input.categoryId);
      await assertTenantMedia(tx, ctx.tenantId, input.images.map((i) => i.mediaId));
      const slug = await resolveSlug(tx, ctx.tenantId, { ...input, slug: input.slug ?? before.slug }, id);

      const existingIds = new Set(before.variants.map((v) => v.id));
      for (const v of input.variants) {
        if (v.id && !existingIds.has(v.id)) throw new AppError("VALIDATION_FAILED", "Varian tidak ditemukan.", { field: "variants" });
      }
      const keptIds = new Set(input.variants.map((v) => v.id).filter((x): x is string => !!x));
      const removedIds = [...existingIds].filter((vid) => !keptIds.has(vid));

      // Stock must be cleared (adjustment) before a variant stops being tracked.
      const mustBeEmpty = before.trackInventory && !input.trackInventory ? [...existingIds] : removedIds;
      if ((await variantsHoldingStock(tx, ctx.tenantId, mustBeEmpty)).length > 0) {
        throw conflict(
          before.trackInventory && !input.trackInventory
            ? "Stok produk ini masih ada. Sesuaikan stok menjadi 0 sebelum mematikan pelacakan stok."
            : "Varian yang dihapus masih memiliki stok. Sesuaikan stoknya menjadi 0 terlebih dahulu.",
        );
      }

      if (removedIds.length) {
        await tx.productVariant.updateMany({ where: { tenantId: ctx.tenantId, id: { in: removedIds } }, data: { isActive: false } });
      }
      for (const [position, v] of input.variants.entries()) {
        const data = { title: v.title, sku: v.sku, price: v.price, compareAtPrice: v.compareAtPrice, weightGrams: v.weightGrams, position };
        if (v.id) await tx.productVariant.update({ where: { id: v.id }, data });
        else await tx.productVariant.create({ data: { ...data, tenantId: ctx.tenantId, productId: id } });
      }

      await tx.productAttribute.deleteMany({ where: { tenantId: ctx.tenantId, productId: id } });
      await tx.productImage.deleteMany({ where: { tenantId: ctx.tenantId, productId: id } });
      await tx.product.update({
        where: { id },
        data: {
          type: input.type,
          status: input.status,
          name: input.name,
          slug,
          summary: input.summary,
          description: input.description,
          categoryId: input.categoryId,
          trackInventory: input.trackInventory,
          seoTitle: input.seoTitle,
          seoDescription: input.seoDescription,
          publishedAt: input.status === "PUBLISHED" ? (before.publishedAt ?? new Date()) : before.publishedAt,
          ...nestedChildren(input),
        },
      });

      if (before.slug !== slug) {
        await recordPathChange(tx, ctx.tenantId, storefrontPaths.product(before.slug), storefrontPaths.product(slug));
      }
      await recordAudit(
        tx,
        audit(ctx, "product.updated", id, { slug, status: input.status, removedVariants: removedIds.length }, meta),
      );
      return { id, slug };
    });
  } catch (error) {
    mapWriteError(error);
  }
}

/**
 * Soft delete: history (orders, stock ledger) keeps pointing at the rows.
 * Requires stock to be cleared first so balances never belong to a ghost.
 */
export async function deleteProduct(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "products.delete");
  await withTenant(ctx.tenantId, async (tx) => {
    const p = await tx.product.findFirst({
      where: { id, tenantId: ctx.tenantId, ...live },
      include: { variants: { select: { id: true } } },
    });
    if (!p) throw notFound("Produk");
    if ((await variantsHoldingStock(tx, ctx.tenantId, p.variants.map((v) => v.id))).length > 0) {
      throw conflict("Produk ini masih memiliki stok atau pesanan yang menahan stok. Sesuaikan stok menjadi 0 terlebih dahulu.");
    }
    await tx.productVariant.updateMany({ where: { tenantId: ctx.tenantId, productId: id }, data: { isActive: false } });
    await tx.product.update({ where: { id }, data: { deletedAt: new Date(), status: "ARCHIVED" } });
    await removeRedirectsTo(tx, ctx.tenantId, storefrontPaths.product(p.slug));
    await recordAudit(tx, audit(ctx, "product.deleted", id, { slug: p.slug }, meta));
  });
}

function audit(ctx: TenantContext, action: string, entityId: string, metadata: Prisma.InputJsonObject, meta: RequestMeta) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType: "product", entityId, metadata, meta };
}
