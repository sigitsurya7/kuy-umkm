import "server-only";
import { storefrontPaths } from "@/lib/storefront-paths";
import { isUniqueViolation } from "@/server/db/errors";
import { withTenant } from "@/server/db/tenant-tx";
import { conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { slugify } from "@/server/modules/tenancy/hostname";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { recordPathChange, removeRedirectsTo } from "./redirects";
import type { CategoryInput } from "./schemas";

export type CategoryView = { id: string; name: string; slug: string; description: string | null; productCount: number };

export async function listCategories(ctx: TenantContext): Promise<CategoryView[]> {
  authorize(ctx, "products.view");
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.productCategory.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: [{ position: "asc" }, { name: "asc" }],
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
    });
    return rows.map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, productCount: c._count.products }));
  });
}

function resolveSlug(input: CategoryInput) {
  const slug = input.slug ?? slugify(input.name);
  if (!slug) throw conflict("Nama kategori tidak dapat dijadikan alamat. Isi alamat (slug) secara manual.", { field: "slug" });
  return slug;
}

export async function createCategory(ctx: TenantContext, input: CategoryInput, meta: RequestMeta) {
  authorize(ctx, "products.create");
  const slug = resolveSlug(input);
  try {
    return await withTenant(ctx.tenantId, async (tx) => {
      const category = await tx.productCategory.create({
        data: { tenantId: ctx.tenantId, name: input.name, slug, description: input.description },
      });
      await recordAudit(tx, audit(ctx, "category.created", category.id, { slug }, meta));
      return { id: category.id, slug };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("Alamat kategori sudah dipakai.", { field: "slug" });
    throw error;
  }
}

export async function updateCategory(ctx: TenantContext, id: string, input: CategoryInput, meta: RequestMeta) {
  authorize(ctx, "products.update");
  const slug = resolveSlug(input);
  try {
    await withTenant(ctx.tenantId, async (tx) => {
      const before = await tx.productCategory.findFirst({ where: { id, tenantId: ctx.tenantId } });
      if (!before) throw notFound("Kategori");
      await tx.productCategory.update({ where: { id }, data: { name: input.name, slug, description: input.description } });
      if (before.slug !== slug) {
        await recordPathChange(tx, ctx.tenantId, storefrontPaths.category(before.slug), storefrontPaths.category(slug));
      }
      await recordAudit(tx, audit(ctx, "category.updated", id, { slug }, meta));
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("Alamat kategori sudah dipakai.", { field: "slug" });
    throw error;
  }
}

/** Products in the category stay; they simply become uncategorized. */
export async function deleteCategory(ctx: TenantContext, id: string, meta: RequestMeta) {
  authorize(ctx, "products.delete");
  await withTenant(ctx.tenantId, async (tx) => {
    const category = await tx.productCategory.findFirst({ where: { id, tenantId: ctx.tenantId } });
    if (!category) throw notFound("Kategori");
    const { count } = await tx.product.updateMany({
      where: { tenantId: ctx.tenantId, categoryId: id },
      data: { categoryId: null },
    });
    await tx.productCategory.delete({ where: { id } });
    await removeRedirectsTo(tx, ctx.tenantId, storefrontPaths.category(category.slug));
    await recordAudit(tx, audit(ctx, "category.deleted", id, { slug: category.slug, productsUncategorized: count }, meta));
  });
}

function audit(ctx: TenantContext, action: string, entityId: string, metadata: Record<string, string | number>, meta: RequestMeta) {
  return {
    tenantId: ctx.tenantId,
    actorType: "USER" as const,
    actorUserId: ctx.userId,
    action,
    entityType: "product_category",
    entityId,
    metadata,
    meta,
  };
}
