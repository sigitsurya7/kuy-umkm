import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, tableRowLinkClass } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { COUNT_STATUS_LABEL } from "@/server/modules/inventory/labels";
import { listCounts } from "@/server/modules/inventory/count.service";
import { listWarehouses } from "@/server/modules/inventory/warehouse.service";
import { pageQuery } from "@/server/modules/shared/schemas";
import { can } from "@/server/modules/tenancy/tenant-context";
import { StartCountDialog } from "../inventory-dialogs";

export const metadata: Metadata = { title: "Stok opname" };

type Props = PageProps<"/t/[tenantSlug]/inventory/counts">;

export default function CountsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Counts {...props} />
    </Suspense>
  );
}

async function Counts({ params, searchParams }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "inventory.view")) return <NoAccess title="Stok opname" />;
  const { page } = pageQuery.parse(await searchParams);
  const canCount = can(ctx, "inventory.adjust");
  const [result, warehouses] = await Promise.all([listCounts(ctx, page), canCount ? listWarehouses(ctx, { activeOnly: true }) : Promise.resolve([])]);
  const base = `/t/${ctx.tenantSlug}/inventory/counts`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stok opname"
        description="Cocokkan stok fisik dengan catatan. Selisih dicatat di riwayat stok saat hasil hitung diposting."
        actions={
          canCount && (
            <StartCountDialog tenantId={ctx.tenantId} tenantSlug={ctx.tenantSlug} warehouses={warehouses.map((w) => ({ id: w.id, label: w.name }))} />
          )
        }
      />
      {result.rows.length === 0 ? (
        <EmptyState title="Belum ada stok opname." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Nomor</TableHead>
                <TableHead>Gudang</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Dibuat</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell card="title">
                    <Link href={`${base}/${c.id}`} className={cn("font-mono text-sm hover:underline", tableRowLinkClass)}>
                      {c.number}
                    </Link>
                  </TableCell>
                  <TableCell label="Gudang" className="text-sm">
                    {c.warehouseName}
                    <span className="block text-xs text-muted-foreground">{c.lineCount} produk</span>
                  </TableCell>
                  <TableCell card="aside">
                    <Badge variant={c.status === "DRAFT" ? "secondary" : "outline"}>{COUNT_STATUS_LABEL[c.status]}</Badge>
                  </TableCell>
                  <TableCell label="Dibuat" className="hidden text-xs text-muted-foreground sm:table-cell">{formatDateTime(c.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath={base} />
    </div>
  );
}
