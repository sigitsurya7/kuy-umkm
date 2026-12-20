import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatDateTime, formatNumber, formatRupiah } from "@/lib/format";
import { LOW_STOCK_THRESHOLD, type BusinessOverview, type PeriodSales } from "@/server/modules/reports/dashboard.service";
import { StatusBadge } from "./orders/status-badge";

/** Dashboard analytics. Figures come from getBusinessOverview; definitions are documented there. */
export function BusinessOverviewPanel({ overview, base, canOrders }: { overview: BusinessOverview; base: string; canOrders: boolean }) {
  const { current, previous, openOrders } = overview;
  const noOrdersYet = current.orders === 0 && previous.orders === 0 && overview.recentOrders.length === 0;

  return (
    // flex + order: on phones the to-do list comes first; desktop order is unchanged.
    <div className="flex flex-col gap-6">
      <section aria-labelledby="sales">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="sales" className="text-sm font-medium">
            Penjualan 30 hari terakhir
          </h2>
          <p className="text-xs text-muted-foreground">Dibandingkan dengan 30 hari sebelumnya</p>
        </div>
        {noOrdersYet ? (
          <p className="mt-3 rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
            Belum ada pesanan. Angka penjualan muncul di sini setelah pembeli memesan lewat website{canOrders && " — aktifkan pemesanan di menu Penjualan"}.
          </p>
        ) : (
          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 sm:rounded-lg">
            <Kpi primary label="Penjualan lunas" value={formatRupiah(current.paidSales)} change={change(current.paidSales, previous.paidSales)} />
            <Kpi label="Pesanan masuk" value={formatNumber(current.orders)} change={change(current.orders, previous.orders)} />
            <Kpi label="Rata-rata pesanan lunas" value={current.paidOrders ? formatRupiah(Math.round(current.paidSales / current.paidOrders)) : "—"} change={avgChange(current, previous)} />
          </dl>
        )}
      </section>

      {canOrders && (openOrders.pending > 0 || openOrders.confirmed > 0 || openOrders.needsAttention > 0) && (
        <section aria-labelledby="todo" className="rounded-xl border p-5 max-sm:order-first max-sm:px-4 max-sm:pb-2 sm:rounded-lg">
          <h2 id="todo" className="text-sm font-medium">
            Perlu ditindaklanjuti
          </h2>
          <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm max-sm:flex-col max-sm:gap-0 max-sm:divide-y">
            {openOrders.pending > 0 && (
              <li>
                <Link href={`${base}/orders?status=PENDING`} className={todoLink}>
                  {formatNumber(openOrders.pending)} pesanan menunggu konfirmasi/pembayaran
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground sm:hidden" aria-hidden />
                </Link>
              </li>
            )}
            {openOrders.confirmed > 0 && (
              <li>
                <Link href={`${base}/orders?status=CONFIRMED`} className={todoLink}>
                  {formatNumber(openOrders.confirmed)} pesanan belum dikirim
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground sm:hidden" aria-hidden />
                </Link>
              </li>
            )}
            {openOrders.needsAttention > 0 && (
              <li>
                <Link href={`${base}/orders?attention=1`} className={`${todoLink} font-medium text-destructive`}>
                  {formatNumber(openOrders.needsAttention)} pesanan perlu perhatian
                  <ChevronRight className="size-4 shrink-0 sm:hidden" aria-hidden />
                </Link>
              </li>
            )}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {overview.recentOrders.length > 0 && (
          <section aria-labelledby="recent-orders" className="min-w-0">
            <h2 id="recent-orders" className="text-sm font-medium">
              Pesanan terbaru
            </h2>
            <ul className="mt-3 divide-y rounded-xl border sm:rounded-lg">
              {overview.recentOrders.map((o) => (
                <li key={o.id} className="relative flex items-center justify-between gap-3 px-4 py-2.5 text-sm max-md:py-3 max-md:active:bg-muted/50">
                  <div className="min-w-0">
                    {canOrders ? (
                      <Link href={`${base}/orders/${o.id}`} className="font-medium hover:underline max-md:after:absolute max-md:after:inset-0">
                        {o.number}
                      </Link>
                    ) : (
                      <span className="font-medium">{o.number}</span>
                    )}
                    <span className="block truncate text-xs text-muted-foreground">
                      {o.customerName} · {formatDateTime(o.placedAt)}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="tabular-nums">{formatRupiah(o.total)}</span>
                    <StatusBadge status={o.status} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {overview.bestSellers.length > 0 && (
          <section aria-labelledby="best-sellers" className="min-w-0">
            <h2 id="best-sellers" className="text-sm font-medium">
              Produk terlaris (30 hari)
            </h2>
            <ol className="mt-3 divide-y rounded-xl border sm:rounded-lg">
              {overview.bestSellers.map((b, i) => (
                <li key={`${b.productName}-${b.variantTitle}-${i}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 truncate">
                    {b.productName}
                    {b.variantTitle && <span className="text-muted-foreground"> · {b.variantTitle}</span>}
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {formatNumber(b.quantity)} terjual
                    <span className="block text-xs text-muted-foreground">{formatRupiah(b.sales)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      {overview.lowStock && overview.lowStock.length > 0 && (
        <section aria-labelledby="low-stock" className="min-w-0">
          <h2 id="low-stock" className="text-sm font-medium">
            Stok menipis
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">Varian dengan stok tersedia {LOW_STOCK_THRESHOLD} atau kurang di semua gudang (stok fisik dikurangi yang sedang ditahan pesanan).</p>
          <ul className="mt-3 divide-y rounded-xl border sm:rounded-lg">
            {overview.lowStock.map((l) => (
              <li key={`${l.productId}-${l.variantTitle}-${l.sku}`} className="relative flex items-center justify-between gap-3 px-4 py-2.5 text-sm max-md:py-3 max-md:active:bg-muted/50">
                <Link href={`${base}/products/${l.productId}`} className="min-w-0 truncate hover:underline max-md:after:absolute max-md:after:inset-0">
                  {l.productName}
                  {l.variantTitle && <span className="text-muted-foreground"> · {l.variantTitle}</span>}
                </Link>
                <span className={l.available <= 0 ? "shrink-0 font-medium text-destructive" : "shrink-0 tabular-nums"}>{l.available <= 0 ? "Habis" : `${formatNumber(l.available)} tersisa`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function change(now: number, before: number): string | null {
  if (before === 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

function avgChange(c: PeriodSales, p: PeriodSales) {
  if (!c.paidOrders || !p.paidOrders) return null;
  return change(c.paidSales / c.paidOrders, p.paidSales / p.paidOrders);
}

const todoLink = "hover:underline max-sm:flex max-sm:min-h-12 max-sm:items-center max-sm:justify-between max-sm:gap-3 max-sm:py-2";

/** `primary` spans the full width on phones (the headline figure). */
function Kpi({ label, value, change, primary = false }: { label: string; value: string; change: string | null; primary?: boolean }) {
  return (
    <div className={primary ? "col-span-2 bg-background px-4 py-4 sm:col-span-1 sm:px-5" : "bg-background px-4 py-3.5 sm:px-5 sm:py-4"}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={primary ? "mt-1 text-2xl font-semibold tabular-nums sm:text-lg" : "mt-1 text-base font-semibold tabular-nums sm:text-lg"}>{value}</dd>
      <dd className="text-xs text-muted-foreground">{change ? `${change} dari periode sebelumnya` : "Belum ada pembanding"}</dd>
    </div>
  );
}
