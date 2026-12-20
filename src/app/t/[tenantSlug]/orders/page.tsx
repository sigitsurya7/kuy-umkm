import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { SearchForm } from "@/components/app/search-form";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, tableRowLinkClass } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatDateTime, formatRupiah } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { CHANNEL_LABEL, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/server/modules/commerce/labels";
import { listOrders } from "@/server/modules/commerce/order.service";
import { orderListQuery } from "@/server/modules/commerce/schemas";
import { can } from "@/server/modules/tenancy/tenant-context";
import { StatusBadge } from "./status-badge";

export const metadata: Metadata = { title: "Pesanan" };

type Props = PageProps<"/t/[tenantSlug]/orders">;

export default function OrdersPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Orders {...props} />
    </Suspense>
  );
}

async function Orders({ params, searchParams }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "orders.view")) return <NoAccess title="Pesanan" />;
  const q = orderListQuery.parse(await searchParams);
  const result = await listOrders(ctx, q);
  const base = `/t/${ctx.tenantSlug}/orders`;

  return (
    <div className="space-y-6">
      <PageHeader title="Pesanan" description="Pesanan dari toko online Anda, lewat WhatsApp maupun pembayaran online." />
      {result.attentionCount > 0 && !q.attention && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {result.attentionCount} pesanan perlu diperiksa (misalnya dibayar setelah kedaluwarsa).{" "}
          <Link href={`${base}?attention=1`} className="font-medium underline">
            Tampilkan
          </Link>
        </p>
      )}
      <SearchForm q={q.q} placeholder="Nomor, nama, atau nomor HP">
        <NativeSelect name="status" defaultValue={q.status ?? ""} aria-label="Status" className="w-44">
          <option value="">Semua status</option>
          {Object.entries(ORDER_STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </NativeSelect>
        {q.attention && <input type="hidden" name="attention" value="1" />}
      </SearchForm>
      {result.rows.length === 0 ? (
        <EmptyState title={q.q || q.status || q.attention ? "Tidak ada pesanan yang cocok." : "Belum ada pesanan."}>
          {!q.q && !q.status && !q.attention && "Pesanan muncul di sini setelah pembeli checkout di website Anda."}
        </EmptyState>
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Nomor</TableHead>
                <TableHead>Pembeli</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Pembayaran</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((o) => (
                <TableRow key={o.id}>
                  <TableCell card="title">
                    <Link href={`${base}/${o.id}`} className={cn("font-mono text-sm hover:underline", tableRowLinkClass)}>
                      {o.number}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {formatDateTime(o.placedAt)} · {CHANNEL_LABEL[o.channel]}
                    </span>
                  </TableCell>
                  <TableCell label="Pembeli" className="text-sm">
                    {o.customerName}
                    <span className="block text-xs text-muted-foreground">{o.itemCount} jenis barang</span>
                  </TableCell>
                  <TableCell label="Status">
                    <div className="flex flex-wrap gap-1 max-md:justify-end">
                      <StatusBadge status={o.status} />
                      {o.needsAttention && <Badge variant="destructive">Perlu diperiksa</Badge>}
                    </div>
                    {o.expiresAt && <span className="block text-xs text-muted-foreground">batas {formatDateTime(o.expiresAt)}</span>}
                  </TableCell>
                  <TableCell label="Pembayaran" className="hidden text-sm md:table-cell">{PAYMENT_STATUS_LABEL[o.paymentStatus]}</TableCell>
                  <TableCell card="aside" className="text-right font-medium tabular-nums md:font-normal">
                    {formatRupiah(o.total)}
                    {o.feePending && <span className="block text-xs text-muted-foreground">+ ongkir belum ditetapkan</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath={base} query={{ q: q.q || undefined, status: q.status, attention: q.attention }} />
    </div>
  );
}
