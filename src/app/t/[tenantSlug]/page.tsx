import { ExternalLink, Globe, PackagePlus, Receipt, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { initials } from "@/lib/initials";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { listRecentActivity } from "@/server/modules/audit/activity.service";
import { getBusinessOverview, getDailySales } from "@/server/modules/reports/dashboard.service";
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
  const { user, ctx } = await requirePageTenant(tenantSlug);
  const base = `/t/${ctx.tenantSlug}`;
  const canReports = can(ctx, "reports.view");
  const [summary, overview, daily, activity] = await Promise.all([
    getTenantSummary(ctx),
    canReports ? getBusinessOverview(ctx) : null,
    canReports ? getDailySales(ctx, 14) : null,
    can(ctx, "audit.view") ? listRecentActivity(ctx, 8) : null,
  ]);
  const { filled, total, missing } = summary.profileCompleteness;
  const firstName = user.name.split(/\s+/)[0] ?? user.name;

  const quick = [
    can(ctx, "products.create") && { href: `${base}/products/new`, label: "Tambah produk", icon: PackagePlus },
    can(ctx, "orders.view") && { href: `${base}/orders`, label: "Kelola pesanan", icon: Receipt },
    can(ctx, "purchasing.manage") && { href: `${base}/purchasing/new`, label: "Buat pembelian", icon: Truck },
    can(ctx, "website.update") && { href: `${base}/website`, label: "Ubah website", icon: Globe },
  ].filter((q) => !!q);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{greeting()}, {firstName}</p>
          <h1 className="mt-1 text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">{summary.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            {summary.websitePublished && summary.websiteUrl ? (
              <Badge variant="success">
                <span aria-hidden className="size-1.5 rounded-full bg-current" /> Website tayang
              </Badge>
            ) : (
              <Badge variant="outline">Website belum diterbitkan</Badge>
            )}
            {summary.primaryHostname && <span className="font-medium break-all text-foreground">{summary.primaryHostname}</span>}
          </p>
        </div>
        {summary.websitePublished && summary.websiteUrl && (
          <Button variant="outline" render={<a href={summary.websiteUrl} target="_blank" rel="noopener noreferrer" />} nativeButton={false} className="max-sm:w-full">
            <ExternalLink /> Lihat website
          </Button>
        )}
      </header>

      {quick.length > 0 && (
        <nav aria-label="Tindakan cepat">
          <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {quick.map((q) => (
              <li key={q.href}>
                <Link
                  href={q.href}
                  className="flex h-full min-h-11 items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium shadow-xs transition-colors outline-none hover:border-primary/30 hover:bg-secondary hover:text-secondary-foreground focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-9"
                >
                  <q.icon className="size-4 shrink-0 text-primary" aria-hidden />
                  {q.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {overview && daily && <BusinessOverviewPanel overview={overview} daily={daily} base={base} canOrders={can(ctx, "orders.view")} />}

      <div className="grid gap-6 lg:grid-cols-5">
        {activity && (
          <Card className="min-w-0 lg:col-span-3">
            <CardHeader>
              <CardTitle>Aktivitas terbaru</CardTitle>
              <CardDescription>Perubahan oleh tim dan sistem</CardDescription>
            </CardHeader>
            <CardContent>
              {activity.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Belum ada aktivitas.</p>
              ) : (
                <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[0.9375rem] before:w-px before:bg-border">
                  {activity.map((a) => (
                    <li key={a.id} className="relative flex gap-3 text-sm">
                      <span aria-hidden className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-[0.6875rem] font-bold text-secondary-foreground ring-4 ring-card">
                        {initials(a.actorName ?? "Sistem")}
                      </span>
                      <span className="min-w-0 pt-1">
                        <span className="font-semibold">{a.actorName ?? "Sistem"}</span> {ACTION_LABEL[a.action] ?? a.action}
                        <time dateTime={a.createdAt.toISOString()} className="block text-xs text-muted-foreground">
                          {formatDateTime(a.createdAt)}
                        </time>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        )}

        <Card className={activity ? "min-w-0 lg:col-span-2" : "min-w-0 lg:col-span-5"}>
          <CardHeader>
            <CardTitle>Bisnis Anda</CardTitle>
            <CardDescription>Kelengkapan profil dan tim</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">Profil bisnis</span>
                <span className="text-muted-foreground tabular-nums">
                  {filled} dari {total} data utama
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Kelengkapan profil bisnis"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={filled}
                className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${total ? (filled / total) * 100 : 0}%` }} />
              </div>
              {missing.length > 0 && (
                <>
                  <p className="mt-3 text-xs text-muted-foreground">Belum diisi — data ini tampil di website dan membantu mesin pencari:</p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {missing.map((m) => (
                      <li key={m} className="rounded-full border bg-background px-2.5 py-0.5 text-xs text-muted-foreground">
                        {m}
                      </li>
                    ))}
                  </ul>
                  {can(ctx, "business.update") && (
                    <Button size="sm" variant="secondary" className="mt-3" render={<Link href={`${base}/profile`} />} nativeButton={false}>
                      Lengkapi profil
                    </Button>
                  )}
                </>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-3 border-t pt-4 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Anggota tim</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{summary.memberCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Paket</dt>
                <dd className="mt-0.5 font-semibold">{summary.planName ?? "—"}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Greeting by the hour in Jakarta (read after the data above, so it is request-time). */
function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Jakarta" }).format(new Date()));
  if (hour < 11) return "Selamat pagi";
  if (hour < 15) return "Selamat siang";
  if (hour < 18) return "Selamat sore";
  return "Selamat malam";
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-2 h-7 w-56" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <Skeleton className="h-72 rounded-xl lg:col-span-3" />
        <Skeleton className="h-72 rounded-xl lg:col-span-2" />
      </div>
    </div>
  );
}
