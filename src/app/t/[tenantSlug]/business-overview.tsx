import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, Clock, PackageMinus, Truck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime, formatNumber, formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LOW_STOCK_THRESHOLD, type BusinessOverview, type DailySales, type PeriodSales } from "@/server/modules/reports/dashboard.service";
import { StatusBadge } from "./orders/status-badge";
import { SalesChart } from "./sales-chart";

/** Dashboard analytics. Figures come from getBusinessOverview / getDailySales; definitions are documented there. */
export function BusinessOverviewPanel({ overview, daily, base, canOrders }: { overview: BusinessOverview; daily: DailySales; base: string; canOrders: boolean }) {
  const { current, previous, openOrders } = overview;
  const noOrdersYet = current.orders === 0 && previous.orders === 0 && overview.recentOrders.length === 0;
  const lowCount = overview.lowStock?.length ?? 0;

  const todos: Todo[] = [];
  if (canOrders) {
    if (openOrders.needsAttention > 0)
      todos.push({ href: `${base}/orders?attention=1`, count: openOrders.needsAttention, label: "pesanan perlu diperiksa", tone: "danger", icon: AlertTriangle });
    if (openOrders.pending > 0)
      todos.push({ href: `${base}/orders?status=PENDING`, count: openOrders.pending, label: "menunggu konfirmasi/pembayaran", tone: "warning", icon: Clock });
    if (openOrders.confirmed > 0) todos.push({ href: `${base}/orders?status=CONFIRMED`, count: openOrders.confirmed, label: "pesanan belum dikirim", tone: "info", icon: Truck });
  }
  if (lowCount > 0) todos.push({ href: `${base}/inventory`, count: lowCount, label: lowCount >= 10 ? "varian atau lebih stoknya menipis" : "varian stoknya menipis", tone: "info", icon: PackageMinus });

  return (
    <div className="flex flex-col gap-6">
      {/* Work that needs the member first: it is why they open the dashboard. */}
      <section aria-labelledby="todo">
        <h2 id="todo" className="sr-only">
          Perlu ditindaklanjuti
        </h2>
        {todos.length === 0 ? (
          <p className="flex items-center gap-3 rounded-xl bg-success-soft px-4 py-3 text-sm text-success">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden />
            <span>
              <span className="font-semibold">Semua beres.</span> Tidak ada pesanan atau stok yang perlu ditindaklanjuti.
            </span>
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {todos.map((t) => (
              <li key={t.href + t.label}>
                <TodoTile {...t} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sales" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="sales" className="text-base font-semibold tracking-tight">
            Penjualan 30 hari terakhir
          </h2>
          <p className="text-xs text-muted-foreground">Dibandingkan dengan 30 hari sebelumnya</p>
        </div>
        {noOrdersYet ? (
          <p className="rounded-xl border border-dashed bg-muted/30 p-5 text-sm text-muted-foreground">
            Belum ada pesanan. Angka penjualan muncul di sini setelah pembeli memesan lewat website{canOrders && " — aktifkan pemesanan di menu Penjualan"}.
          </p>
        ) : (
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi primary label="Penjualan lunas" value={formatRupiah(current.paidSales)} change={change(current.paidSales, previous.paidSales)} />
            <Kpi label="Pesanan masuk" value={formatNumber(current.orders)} change={change(current.orders, previous.orders)} />
            <Kpi label="Pesanan lunas" value={formatNumber(current.paidOrders)} change={change(current.paidOrders, previous.paidOrders)} />
            <Kpi label="Rata-rata pesanan lunas" value={current.paidOrders ? formatRupiah(Math.round(current.paidSales / current.paidOrders)) : "—"} change={avgChange(current, previous)} />
          </dl>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-3">
          <CardHeader>
            <CardTitle>Penjualan lunas harian</CardTitle>
            <CardDescription>
              <span className="max-sm:hidden">{daily.length}</span>
              <span className="sm:hidden">{Math.min(7, daily.length)}</span> hari terakhir · pesanan lunas yang tidak dibatalkan
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SalesChart days={daily} />
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-2">
          <CardHeader>
            <CardTitle>Produk terlaris</CardTitle>
            <CardDescription>Jumlah terjual, 30 hari terakhir</CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            {overview.bestSellers.length === 0 ? (
              <Quiet>Belum ada produk yang terjual dalam 30 hari terakhir.</Quiet>
            ) : (
              <ol className="space-y-3.5">
                {overview.bestSellers.map((b, i) => {
                  const top = overview.bestSellers[0].quantity || 1;
                  return (
                    <li key={`${b.productName}-${b.variantTitle}-${i}`} className="text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate font-medium">
                          {b.productName}
                          {b.variantTitle && <span className="font-normal text-muted-foreground"> · {b.variantTitle}</span>}
                        </span>
                        <span className="shrink-0 tabular-nums">{formatNumber(b.quantity)} terjual</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3">
                        <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <span className="block h-full rounded-full bg-chart-1" style={{ width: `${(b.quantity / top) * 100}%` }} />
                        </span>
                        <span className="w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{formatRupiah(b.sales)}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="min-w-0 gap-2">
          <CardHeader>
            <CardTitle>Pesanan terbaru</CardTitle>
            {canOrders && (
              <CardAction>
                <SeeAll href={`${base}/orders`}>Semua pesanan</SeeAll>
              </CardAction>
            )}
          </CardHeader>
          <CardContent className="px-2">
            {overview.recentOrders.length === 0 ? (
              <Quiet className="px-3">Belum ada pesanan.</Quiet>
            ) : (
              <ul>
                {overview.recentOrders.map((o) => (
                  <li key={o.id} className="relative flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-muted/60 max-md:min-h-14">
                    <div className="min-w-0">
                      {canOrders ? (
                        <Link href={`${base}/orders/${o.id}`} className="font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50">
                          {o.number}
                        </Link>
                      ) : (
                        <span className="font-semibold">{o.number}</span>
                      )}
                      <span className="block truncate text-xs text-muted-foreground">
                        {o.customerName} · {formatDateTime(o.placedAt)}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-medium tabular-nums">{formatRupiah(o.total)}</span>
                      <StatusBadge status={o.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {overview.lowStock && (
          <Card className="min-w-0 gap-2">
            <CardHeader>
              <CardTitle>Stok menipis</CardTitle>
              <CardDescription>Tersedia {LOW_STOCK_THRESHOLD} atau kurang di semua gudang (fisik dikurangi yang ditahan pesanan)</CardDescription>
              <CardAction>
                <SeeAll href={`${base}/inventory`}>Kelola stok</SeeAll>
              </CardAction>
            </CardHeader>
            <CardContent className="px-2">
              {overview.lowStock.length === 0 ? (
                <Quiet className="px-3">Semua stok aman.</Quiet>
              ) : (
                <ul>
                  {overview.lowStock.map((l) => (
                    <li key={`${l.productId}-${l.variantTitle}-${l.sku}`} className="relative flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-muted/60 max-md:min-h-12">
                      <Link href={`${base}/products/${l.productId}`} className="min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50">
                        {l.productName}
                        {l.variantTitle && <span className="text-muted-foreground"> · {l.variantTitle}</span>}
                      </Link>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                          l.available <= 0 ? "bg-destructive-soft text-destructive" : "bg-warning-soft text-warning",
                        )}
                      >
                        {l.available <= 0 ? "Habis" : `${formatNumber(l.available)} tersisa`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

type Todo = { href: string; count: number; label: string; tone: "danger" | "warning" | "info"; icon: LucideIcon };

const TODO_TONE = {
  danger: "bg-destructive-soft text-destructive",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
};

function TodoTile({ href, count, label, tone, icon: Icon }: Todo) {
  return (
    <Link
      href={href}
      className="group flex h-full items-center gap-3 rounded-xl border bg-card p-3.5 shadow-xs transition-all outline-none hover:-translate-y-px hover:border-foreground/15 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", TODO_TONE[tone])}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl leading-none font-bold tabular-nums">{formatNumber(count)}</span>
        <span className="mt-1 block text-xs text-muted-foreground">{label}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

function SeeAll({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded-md text-xs font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11">
      {children}
      <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  );
}

function Quiet({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("py-6 text-center text-sm text-muted-foreground", className)}>{children}</p>;
}

function change(now: number, before: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}

function avgChange(c: PeriodSales, p: PeriodSales) {
  if (!c.paidOrders || !p.paidOrders) return null;
  return change(c.paidSales / c.paidOrders, p.paidSales / p.paidOrders);
}

/** KPI card. The trend chip says the direction in words and an arrow, not by colour alone. `primary` spans both columns on phones. */
function Kpi({ label, value, change, primary = false }: { label: string; value: string; change: number | null; primary?: boolean }) {
  const up = change !== null && change > 0;
  const down = change !== null && change < 0;
  const Arrow = up ? ArrowUpRight : ArrowDownRight;
  return (
    <div className={cn("rounded-xl border bg-card p-4 shadow-xs", primary && "max-lg:col-span-2")}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1.5 font-bold tracking-tight tabular-nums", primary ? "text-2xl" : "text-xl")}>{value}</dd>
      <dd className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        {change === null ? (
          "Belum ada pembanding"
        ) : (
          <>
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold tabular-nums",
                up && "bg-success-soft text-success",
                down && "bg-destructive-soft text-destructive",
                !up && !down && "bg-muted text-muted-foreground",
              )}
            >
              {(up || down) && <Arrow className="size-3" aria-hidden />}
              <span className="sr-only">{up ? "naik" : down ? "turun" : "tetap"}</span>
              {change > 0 ? "+" : ""}
              {change}%
            </span>
            dari periode sebelumnya
          </>
        )}
      </dd>
    </div>
  );
}
