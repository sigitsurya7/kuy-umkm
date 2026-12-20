import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { listRecentActivity } from "@/server/modules/audit/activity.service";
import { getBusinessOverview } from "@/server/modules/reports/dashboard.service";
import { getTenantSummary } from "@/server/modules/tenancy/summary.service";
import { BusinessOverviewPanel } from "./business-overview";
import { can } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Ringkasan" };

const ACTION_LABEL: Record<string, string> = {
  "tenant.created": "membuat bisnis",
  "member.added": "menambahkan anggota tim",
  "member.updated": "mengubah peran anggota tim",
  "member.removed": "menghapus anggota tim",
  "business_profile.updated": "memperbarui profil bisnis",
  "category.created": "menambahkan kategori",
  "category.updated": "mengubah kategori",
  "category.deleted": "menghapus kategori",
  "product.created": "menambahkan produk",
  "product.updated": "mengubah produk",
  "product.deleted": "menghapus produk",
  "customer.created": "menambahkan pelanggan",
  "customer.updated": "mengubah data pelanggan",
  "customer.deleted": "menghapus pelanggan",
  "warehouse.created": "menambahkan gudang",
  "warehouse.updated": "mengubah gudang",
  "inventory.adjusted": "menyesuaikan stok",
  "inventory.transferred": "mentransfer stok",
  "stock_count.started": "memulai stok opname",
  "stock_count.posted": "memposting stok opname",
  "stock_count.cancelled": "membatalkan stok opname",
  "supplier.created": "menambahkan pemasok",
  "supplier.updated": "mengubah pemasok",
  "supplier.deleted": "menghapus pemasok",
  "purchase_order.created": "membuat pesanan pembelian",
  "purchase_order.updated": "mengubah pesanan pembelian",
  "purchase_order.ordered": "menandai pesanan pembelian sudah dipesan",
  "purchase_order.cancelled": "membatalkan pesanan pembelian",
  "purchase_order.received": "mencatat penerimaan barang",
  "member.account_deleted": "menghapus akunnya",
  "order.placed": "menerima pesanan baru",
  "order.confirmed": "mengonfirmasi pesanan",
  "order.marked_paid": "mencatat pembayaran pesanan",
  "order.shipped": "mengirim pesanan",
  "order.completed": "menyelesaikan pesanan",
  "order.cancelled": "membatalkan pesanan",
  "order.expired": "pesanan kedaluwarsa",
  "order.refunded": "mencatat pengembalian dana",
  "order.shipping_fee_set": "menetapkan ongkir pesanan",
  "order.attention_cleared": "menangani pesanan yang perlu perhatian",
  "commerce.settings_updated": "mengubah pengaturan penjualan",
  "shipping_method.created": "menambahkan metode pengiriman",
  "shipping_method.updated": "mengubah metode pengiriman",
  "shipping_method.deleted": "menghapus metode pengiriman",
  "payment_credential.saved": "menyimpan kunci pembayaran",
  "payment_credential.deleted": "menghapus kunci pembayaran",
  "website.draft_saved": "menyimpan draf website",
  "website.published": "menerbitkan website",
  "website.revision_restored": "memulihkan versi website",
  "website.settings_updated": "mengubah pengaturan website",
  "domain.added": "menambahkan domain",
  "domain.verified": "memverifikasi domain",
  "domain.primary_set": "mengganti domain utama",
  "domain.removed": "menghapus domain",
  "tenant.suspended": "menangguhkan bisnis (admin platform)",
  "tenant.reactivated": "mengaktifkan kembali bisnis (admin platform)",
  "tenant.plan_changed": "mengubah paket (admin platform)",
};

export default function OverviewPage({ params }: PageProps<"/t/[tenantSlug]">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview params={params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: PageProps<"/t/[tenantSlug]">["params"] }) {
  const { tenantSlug } = await params;
  const { ctx } = await requirePageTenant(tenantSlug);
  const summary = await getTenantSummary(ctx);
  const overview = can(ctx, "reports.view") ? await getBusinessOverview(ctx) : null;
  const activity = can(ctx, "audit.view") ? await listRecentActivity(ctx) : null;
  const { filled, total, missing } = summary.profileCompleteness;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-xl font-semibold tracking-tight max-md:text-[1.375rem] max-md:leading-tight">{summary.name}</h1>
        {summary.primaryHostname && (
          <p className="mt-1 text-sm text-muted-foreground">
            Alamat website: <span className="font-medium break-all text-foreground">{summary.primaryHostname}</span>
            <span className="ml-2">
              ·{" "}
              {summary.websitePublished && summary.websiteUrl ? (
                <a href={summary.websiteUrl} target="_blank" rel="noopener noreferrer" className="hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:font-medium max-md:text-primary">
                  lihat website
                </a>
              ) : (
                "website belum diterbitkan"
              )}
            </span>
          </p>
        )}
      </header>

      {overview && <BusinessOverviewPanel overview={overview} base={`/t/${ctx.tenantSlug}`} canOrders={can(ctx, "orders.view")} />}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 sm:rounded-lg">
        <Stat label="Anggota tim" value={String(summary.memberCount)} />
        <Stat label="Paket" value={summary.planName ?? "—"} />
        <Stat label="Profil bisnis" value={`${filled} dari ${total} data utama`} wide />
      </dl>

      {missing.length > 0 && (
        <section aria-labelledby="profile-gaps" className="rounded-xl border p-5 max-sm:px-4 sm:rounded-lg">
          <h2 id="profile-gaps" className="text-sm font-medium">
            Lengkapi profil bisnis
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Data ini akan tampil di website dan membantu pelanggan serta mesin pencari memahami bisnis Anda.</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {missing.map((m) => (
              <li key={m} className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">
                {m}
              </li>
            ))}
          </ul>
          {can(ctx, "business.update") && (
            <Link href={`/t/${ctx.tenantSlug}/profile`} className="mt-4 inline-block text-sm font-medium text-primary hover:underline max-sm:mt-2 max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
              Lengkapi profil sekarang
            </Link>
          )}
        </section>
      )}

      {activity && (
        <section aria-labelledby="activity">
          <h2 id="activity" className="text-sm font-medium">
            Aktivitas terbaru
          </h2>
          {activity.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Belum ada aktivitas.</p>
          ) : (
            <ol className="mt-3 divide-y rounded-xl border sm:rounded-lg">
              {activity.map((a) => (
                <li key={a.id} className="flex flex-col gap-0.5 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="font-medium">{a.actorName ?? "Sistem"}</span> {ACTION_LABEL[a.action] ?? a.action}
                  </span>
                  <time dateTime={a.createdAt.toISOString()} className="text-xs text-muted-foreground">
                    {formatDateTime(a.createdAt)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 bg-background px-4 py-3.5 sm:col-span-1 sm:px-5 sm:py-4" : "bg-background px-4 py-3.5 sm:px-5 sm:py-4"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-base font-medium">{value}</dd>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-8">
      <div>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-2 h-4 w-72" />
      </div>
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
