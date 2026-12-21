import { Notice } from "@/components/app/notice";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatRupiah } from "@/lib/format";
import { formatIndonesianPhone } from "@/lib/phone";
import { loadOr404, requirePageTenant } from "@/server/http/page-auth";
import { CHANNEL_LABEL, PAYMENT_STATUS_LABEL, PROVIDER_LABEL } from "@/server/modules/commerce/labels";
import { getOrder } from "@/server/modules/commerce/order.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { OrderActions } from "../order-actions";
import { StatusBadge } from "../status-badge";

export const metadata: Metadata = { title: "Detail pesanan" };

type Props = PageProps<"/t/[tenantSlug]/orders/[orderId]">;

export default function OrderPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Order params={params} />
    </Suspense>
  );
}

const ATTEMPT_LABEL = { PENDING: "Menunggu", PAID: "Dibayar", FAILED: "Gagal", EXPIRED: "Kedaluwarsa" } as const;

async function Order({ params }: { params: Props["params"] }) {
  const { tenantSlug, orderId } = await params;
  const { ctx } = await requirePageTenant(tenantSlug);
  if (!can(ctx, "orders.view")) return <NoAccess title="Pesanan" />;
  const o = await loadOr404(orderId, (id) => getOrder(ctx, id));
  const endpoint = `/api/v1/tenants/${ctx.tenantId}/orders/${o.id}`;
  const address = [o.shippingAddress, o.shippingCity, o.shippingProvince, o.shippingPostalCode].filter(Boolean).join(", ");

  return (
    <div className="space-y-6">
      <Link href={`/t/${ctx.tenantSlug}/orders`} className="text-sm text-muted-foreground hover:text-foreground max-md:-my-3 max-md:inline-block max-md:py-3">
        ← Semua pesanan
      </Link>
      <PageHeader
        title={`Pesanan ${o.number}`}
        description={`${formatDateTime(o.placedAt)} · ${CHANNEL_LABEL[o.channel]} · ${PAYMENT_STATUS_LABEL[o.paymentStatus]}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={o.status} />
            {o.needsAttention && <Badge variant="destructive">Perlu diperiksa</Badge>}
          </div>
        }
      />

      {o.needsAttention && (
        <Notice tone="warning">
          Pesanan ini perlu diperiksa. Lihat riwayat di bawah untuk penyebabnya (misalnya dibayar setelah kedaluwarsa atau jumlah pembayaran tidak
          cocok).
        </Notice>
      )}
      {o.expiresAt && (
        <p className="text-sm text-muted-foreground">
          {o.channel === "WHATSAPP" ? "Konfirmasi" : "Pembayaran"} paling lambat {formatDateTime(o.expiresAt)}; setelah itu pesanan kedaluwarsa dan stok
          dilepas.
        </p>
      )}

      <OrderActions endpoint={endpoint} actions={o.actions} status={o.status} />

      {/* Phones: items, then buyer/shipping, then history. Desktop: items and history left, details right. */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:grid-rows-[auto_1fr]">
        <div className="min-w-0 xl:col-start-1">
          <TableFrame>
            <Table cards>
              <TableHeader>
                <TableRow>
                  <TableHead>Produk</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {o.items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell card="title" className="text-sm">
                      {i.productName}
                      {(i.variantTitle || i.sku) && (
                        <span className="block text-xs text-muted-foreground">{[i.variantTitle, i.sku && `SKU ${i.sku}`].filter(Boolean).join(" · ")}</span>
                      )}
                    </TableCell>
                    <TableCell label="Jumlah" className="text-right tabular-nums">
                      {i.quantity} × {formatRupiah(i.unitPrice)}
                    </TableCell>
                    <TableCell card="aside" className="text-right tabular-nums">{formatRupiah(i.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2}>Subtotal</TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupiah(o.subtotal)}</TableCell>
                </TableRow>
                {o.shippingMethodName && (
                  <TableRow>
                    <TableCell colSpan={2}>Ongkir · {o.shippingMethodName}</TableCell>
                    <TableCell className="text-right tabular-nums">{o.feePending ? "belum ditetapkan" : formatRupiah(o.shippingFee ?? 0)}</TableCell>
                  </TableRow>
                )}
                <TableRow>
                  <TableCell colSpan={2} className="font-semibold">
                    Total
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatRupiah(o.total)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </TableFrame>
        </div>

        <div className="xl:col-start-1">
          <section className="space-y-2">
            <h2 className="font-semibold">Riwayat</h2>
            <ol className="space-y-3 border-l pl-4 text-sm">
              {o.events.map((e) => (
                <li key={e.id}>
                  <span className="block text-xs text-muted-foreground">
                    {formatDateTime(e.createdAt)} · {e.actor}
                  </span>
                  {e.message}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-4 text-sm max-xl:row-start-2 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:space-y-6">
          <section className="space-y-1 rounded-xl border p-4 md:rounded-lg">
            <h2 className="font-semibold">Pembeli</h2>
            <p>{o.customerName}</p>
            <p>
              <a href={`https://wa.me/${o.customerPhone}`} target="_blank" rel="noopener noreferrer" className="underline max-md:inline-block max-md:py-3">
                {formatIndonesianPhone(o.customerPhone)}
              </a>
            </p>
            {o.customerEmail && <p className="break-all">{o.customerEmail}</p>}
            {o.note && <p className="pt-2 whitespace-pre-line text-muted-foreground">Catatan: {o.note}</p>}
          </section>
          {o.shippingMethodName && (
            <section className="space-y-1 rounded-xl border p-4 md:rounded-lg">
              <h2 className="font-semibold">Pengiriman</h2>
              <p>{o.shippingMethodName}</p>
              {address && <p className="text-muted-foreground">{address}</p>}
              {o.courier && (
                <p>
                  {o.courier}
                  {o.trackingNumber && ` · resi ${o.trackingNumber}`}
                </p>
              )}
            </section>
          )}
          {o.payments.length > 0 && (
            <section className="space-y-2 rounded-xl border p-4 md:rounded-lg">
              <h2 className="font-semibold">Percobaan pembayaran</h2>
              <ul className="space-y-2">
                {o.payments.map((p) => (
                  <li key={p.id}>
                    {PROVIDER_LABEL[p.provider]} {p.mode === "SANDBOX" && <Badge variant="outline">Sandbox</Badge>} · {ATTEMPT_LABEL[p.status]} ·{" "}
                    {formatRupiah(p.amount)}
                    <span className="block text-xs break-all text-muted-foreground">
                      {formatDateTime(p.createdAt)}
                      {p.providerReference && ` · ref ${p.providerReference}`}
                      {p.providerStatus && ` · ${p.providerStatus}`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
