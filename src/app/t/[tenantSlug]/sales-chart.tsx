"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

type Day = { date: string; paidSales: number; paidOrders: number };

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
const dayLabel = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Round the axis maximum up to 1, 2 or 5 × 10ⁿ so gridlines land on readable values. */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

/**
 * Paid sales per day (one series → one hue, no legend). Columns grow from a
 * single baseline, ≤ 24px wide with a 4px rounded top; each column is a
 * focusable hit area taller than its bar that shows the exact figures. The
 * same numbers are available as a table.
 */
export function SalesChart({ days }: { days: Day[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(...days.map((d) => d.paidSales)));
  const ticks = [max, max / 2, 0];
  const empty = days.every((d) => d.paidSales === 0);

  return (
    <div>
      <div className="relative flex h-52 gap-3">
        {/* y axis */}
        <div aria-hidden className="flex w-12 shrink-0 flex-col justify-between pb-6 text-right text-[0.6875rem] text-muted-foreground tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {t === 0 ? "0" : compact.format(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {/* gridlines (recessive) */}
          <div aria-hidden className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
            {ticks.map((t) => (
              <span key={t} className={cn("border-t", t === 0 ? "border-border" : "border-dashed border-border/70")} />
            ))}
          </div>
          {empty && (
            <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-muted-foreground">Belum ada penjualan lunas dalam {days.length} hari terakhir.</p>
          )}
          <ol className="relative flex h-full items-stretch" onMouseLeave={() => setActive(null)} aria-label="Penjualan lunas per hari">
            {days.map((d, i) => {
              const h = (d.paidSales / max) * 100;
              const phoneHidden = i < days.length - 7;
              const label = `${dayLong.format(asDate(d.date))}: ${rupiah.format(d.paidSales)}, ${d.paidOrders} pesanan lunas`;
              return (
                <li key={d.date} className={cn("relative flex min-w-0 flex-1 flex-col", phoneHidden && "max-sm:hidden")}>
                  <button
                    type="button"
                    aria-label={label}
                    onMouseEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="group/bar relative flex flex-1 items-end justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span aria-hidden className={cn("absolute inset-x-0.5 inset-y-0 rounded-md transition-colors", active === i && "bg-muted")} />
                    <span
                      aria-hidden
                      style={{ height: d.paidSales > 0 ? `max(${h}%, 3px)` : 0 }}
                      className={cn("relative w-full max-w-6 rounded-t-[4px] bg-chart-1 transition-[height,opacity] duration-300", active !== null && active !== i && "opacity-60")}
                    />
                  </button>
                  <span aria-hidden className={cn("flex h-6 items-end justify-center text-[0.6875rem] whitespace-nowrap text-muted-foreground", (days.length - 1 - i) % 2 === 1 && "invisible")}>
                    {dayLabel.format(asDate(d.date))}
                  </span>
                  {active === i && <Tip day={d} phoneLeft={i < days.length - 3} wideLeft={i < days.length / 2} />}
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <details className="group/table mt-3 text-sm">
        <summary className="inline-flex min-h-9 cursor-pointer items-center rounded-md text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11">
          Tampilkan sebagai tabel
        </summary>
        <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">Tanggal</th>
                <th className="px-3 py-2 text-right font-semibold">Penjualan lunas</th>
                <th className="px-3 py-2 text-right font-semibold">Pesanan</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {days.map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5">{dayLabel.format(asDate(d.date))}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{rupiah.format(d.paidSales)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{d.paidOrders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** Exact figures for the hovered/focused day, anchored to its column: it opens towards the middle of the plot (phones show only the last 7 days). */
function Tip({ day, phoneLeft, wideLeft }: { day: Day; phoneLeft: boolean; wideLeft: boolean }) {
  return (
    <div
      role="status"
      className={cn(
        "pointer-events-none absolute top-0 z-10 w-max rounded-lg bg-popover px-3 py-2 text-xs shadow-lg ring-1 ring-foreground/8",
        phoneLeft ? "max-sm:left-1/2" : "max-sm:right-1/2",
        wideLeft ? "sm:left-1/2" : "sm:right-1/2",
      )}
    >
      <p className="font-medium text-muted-foreground">{dayLong.format(asDate(day.date))}</p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums">{rupiah.format(day.paidSales)}</p>
      <p className="text-muted-foreground">{day.paidOrders} pesanan lunas</p>
    </div>
  );
}
