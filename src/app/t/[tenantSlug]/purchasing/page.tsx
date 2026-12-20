import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, tableRowLinkClass } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatDate, formatRupiah } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { PO_STATUS_LABEL } from "@/server/modules/inventory/labels";
import { listPurchaseOrders } from "@/server/modules/inventory/purchase-order.service";
import { can } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Pembelian" };

const query = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  status: z.enum(["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]).optional().catch(undefined),
});

type Props = PageProps<"/t/[tenantSlug]/purchasing">;

export default function PurchasingPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Purchasing {...props} />
    </Suspense>
  );
}

async function Purchasing({ params, searchParams }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "purchasing.manage")) return <NoAccess title="Pembelian" />;
  const q = query.parse(await searchParams);
  const result = await listPurchaseOrders(ctx, q);
  const base = `/t/${ctx.tenantSlug}/purchasing`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan pembelian"
        description="Catat pembelian barang dari pemasok. Stok bertambah saat barang diterima."
        actions={
          <Link href={`${base}/new`} className={buttonVariants()}>
            <Plus />
            Buat pesanan
          </Link>
        }
      />
      <form className="flex gap-2">
        <NativeSelect name="status" defaultValue={q.status ?? ""} aria-label="Status" className="w-48">
          <option value="">Semua status</option>
          {Object.entries(PO_STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="outline">
          Terapkan
        </Button>
      </form>
      {result.rows.length === 0 ? (
        <EmptyState title="Belum ada pesanan pembelian." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Nomor</TableHead>
                <TableHead>Pemasok</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((po) => (
                <TableRow key={po.id}>
                  <TableCell card="title">
                    <Link href={`${base}/${po.id}`} className={cn("font-mono text-sm hover:underline", tableRowLinkClass)}>
                      {po.number}
                    </Link>
                  </TableCell>
                  <TableCell label="Pemasok" className="text-sm">
                    {po.supplierName}
                    <span className="block text-xs text-muted-foreground">
                      {po.warehouseName}
                      {po.expectedAt && ` · tiba ${formatDate(po.expectedAt)}`}
                    </span>
                  </TableCell>
                  <TableCell label="Status">
                    <Badge variant={po.status === "RECEIVED" || po.status === "CANCELLED" ? "outline" : "secondary"}>{PO_STATUS_LABEL[po.status]}</Badge>
                  </TableCell>
                  <TableCell card="aside" className="text-right tabular-nums max-md:font-medium">{formatRupiah(po.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath={base} query={{ status: q.status }} />
    </div>
  );
}
