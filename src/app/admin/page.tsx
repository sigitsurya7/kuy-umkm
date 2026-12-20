import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes, formatNumber, formatRupiah } from "@/lib/format";
import { requirePageAdmin } from "@/server/http/page-auth";
import { getPlatformUsage } from "@/server/modules/platform/usage.service";

export const metadata: Metadata = { title: "Penggunaan" };

export default function AdminHomePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Usage />
    </Suspense>
  );
}

async function Usage() {
  const { admin } = await requirePageAdmin();
  const u = await getPlatformUsage(admin);
  return (
    <div className="space-y-8">
      <PageHeader title="Penggunaan platform" description="Dihitung langsung dari database saat halaman dibuka. Periode “30 hari” dihitung mundur dari sekarang." />

      <Group title="Bisnis">
        <Stat label="Total" value={formatNumber(u.tenants.total)} />
        <Stat label="Aktif" value={formatNumber(u.tenants.active)} />
        <Stat label="Ditangguhkan" value={formatNumber(u.tenants.suspended)} />
        <Stat label="Baru (30 hari)" value={formatNumber(u.tenants.new30d)} />
        <Stat label="Website terbit" value={formatNumber(u.tenants.withPublishedWebsite)} />
      </Group>

      <Group title="Pengguna">
        <Stat label="Total" value={formatNumber(u.users.total)} />
        <Stat label="Nonaktif" value={formatNumber(u.users.disabled)} />
        <Stat label="Baru (30 hari)" value={formatNumber(u.users.new30d)} />
        <Stat label="Sesi aktif" value={formatNumber(u.users.activeSessions)} />
      </Group>

      <Group title="Transaksi tenant (30 hari)">
        <Stat label="Pesanan" value={formatNumber(u.orders.last30d)} />
        <Stat label="Pesanan lunas" value={formatNumber(u.orders.paidLast30d)} />
        <Stat label="Nilai pesanan lunas" value={formatRupiah(u.orders.paidRevenue30d)} hint="Pembayaran pembeli ke tenant, bukan pendapatan platform." />
      </Group>

      <Group title="Sumber daya">
        <Stat label="Produk" value={formatNumber(u.catalog.products)} />
        <Stat label="Gambar" value={`${formatNumber(u.media.count)} · ${formatBytes(u.media.bytes)}`} />
        <Stat label="Domain sendiri aktif" value={`${formatNumber(u.domains.customActive)} dari ${formatNumber(u.domains.custom)}`} />
        <Stat label="Domain menunggu verifikasi" value={formatNumber(u.domains.customPending)} />
      </Group>

      <section aria-labelledby="top-tenants">
        <h2 id="top-tenants" className="text-sm font-medium">
          Bisnis dengan pesanan terbanyak (30 hari)
        </h2>
        {u.topTenants.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Belum ada pesanan dalam 30 hari terakhir.</p>
        ) : (
          <ol className="mt-3 divide-y rounded-lg border">
            {u.topTenants.map((t) => (
              <li key={t.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <Link href={`/admin/tenants/${t.id}`} className="font-medium hover:underline max-md:-my-3 max-md:py-3">
                  {t.name} <span className="font-normal text-muted-foreground">({t.slug})</span>
                </Link>
                <span>{formatNumber(t.orders30d)} pesanan</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-medium">{title}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-5">{children}</dl>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-background px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-base font-medium tabular-nums">{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}
