import "server-only";
import { systemDb } from "@/server/db/clients";
import { AppError, notFound } from "@/server/errors";
import { log } from "@/server/log";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { storage } from "@/server/modules/media/storage";
import { adminAudit, authorizeAdmin, type AdminContext } from "./admin-context";

/**
 * Permanent deletion of a tenant and all of its data (docs/security.md →
 * Data retention). Two deliberate steps: the tenant must already be
 * SUSPENDED, and the admin must type its slug.
 *
 * Several history FKs are RESTRICT and the ledgers are append-only, so rows
 * are deleted child-first in one transaction with `app.purge_tenant_id`
 * set transaction-locally; the append-only trigger lets DELETE through only
 * for rows of that tenant. audit_logs entries are kept (no FK): the
 * platform audit trail, including this purge, outlives the tenant.
 * Stored images are removed after commit; a failure there is logged and
 * leaves only unreachable objects (keys contain the tenant id for cleanup).
 */

/** Child-first order; table names are constants, never input. */
const TENANT_TABLES = [
  "payment_webhook_events",
  "payments",
  "order_events",
  "order_items",
  "orders",
  "stock_count_lines",
  "stock_counts",
  "stock_transfer_lines",
  "stock_transfers",
  "purchase_order_lines",
  "purchase_orders",
  "stock_reservations",
  "stock_movements",
  "inventory_balances",
  "product_images",
  "product_attributes",
  "product_variants",
  "products",
  "product_categories",
  "url_redirects",
  "customers",
  "suppliers",
  "warehouses",
  "shipping_methods",
  "payment_credentials",
  "commerce_settings",
  "websites",
  "website_revisions",
  "business_profiles",
  "media_assets",
  "tenant_counters",
  "tenant_domains",
  "tenant_subscriptions",
  "tenant_members",
] as const;

export async function purgeTenant(admin: AdminContext, tenantId: string, confirmSlug: string, meta: RequestMeta): Promise<{ rows: number; images: number }> {
  authorizeAdmin(admin, "manage");
  const db = systemDb();
  const { keys, rows, slug } = await db.$transaction(
    async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { slug: true, status: true, profile: { select: { name: true } } } });
      if (!tenant) throw notFound("Bisnis");
      if (tenant.status !== "SUSPENDED") throw new AppError("CONFLICT", "Tangguhkan bisnis ini terlebih dahulu sebelum menghapusnya permanen.");
      if (confirmSlug.trim() !== tenant.slug) throw new AppError("VALIDATION_FAILED", "Ketik alamat bisnis dengan tepat untuk konfirmasi.", { fields: { confirmSlug: ["Tidak cocok."] } });

      // Row-locks the tenant so a concurrent purge or reactivation waits.
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
      await tx.$executeRaw`SELECT set_config('app.purge_tenant_id', ${tenantId}, true)`;
      const media = await tx.mediaAsset.findMany({ where: { tenantId }, select: { objectKey: true } });
      let deleted = 0;
      for (const table of TENANT_TABLES) {
        deleted += await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id = $1::uuid`, tenantId);
      }
      await tx.tenant.delete({ where: { id: tenantId } });
      await recordAudit(
        tx,
        adminAudit(admin, "tenant.purged", { tenantId, entityType: "tenant", entityId: tenantId }, { slug: tenant.slug, name: tenant.profile?.name ?? null, rows: deleted, images: media.length }, meta),
      );
      return { keys: media.map((m) => m.objectKey), rows: deleted, slug: tenant.slug };
    },
    { timeout: 120_000 },
  );

  let removed = 0;
  for (const key of keys) {
    try {
      await storage().remove(key);
      removed++;
    } catch (error) {
      log.error("purge_media_remove_failed", { tenantId, key, error });
    }
  }
  log.info("tenant_purged", { tenantId, slug, rows, images: removed });
  return { rows, images: removed };
}
