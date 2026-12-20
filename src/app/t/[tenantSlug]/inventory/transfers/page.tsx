import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatNumber } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { listTrackedVariants, listTransfers } from "@/server/modules/inventory/stock.service";
import { listWarehouses } from "@/server/modules/inventory/warehouse.service";
import { pageQuery } from "@/server/modules/shared/schemas";
import { can } from "@/server/modules/tenancy/tenant-context";
import { TransferDialog } from "../inventory-dialogs";

export const metadata: Metadata = { title: "Transfer stok" };

type Props = PageProps<"/t/[tenantSlug]/inventory/transfers">;

export default function TransfersPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Transfers {...props} />
    </Suspense>
  );
}

async function Transfers({ params, searchParams }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "inventory.view")) return <NoAccess title="Transfer stok" />;
  const { page } = pageQuery.parse(await searchParams);
  const canTransfer = can(ctx, "inventory.transfer");
  const [result, warehouses, variants] = await Promise.all([
    listTransfers(ctx, page),
    canTransfer ? listWarehouses(ctx, { activeOnly: true }) : Promise.resolve([]),
    canTransfer ? listTrackedVariants(ctx) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transfer stok"
        description="Pindahkan stok antar gudang."
        actions={
          canTransfer && (
            <TransferDialog
              tenantId={ctx.tenantId}
              warehouses={warehouses.map((w) => ({ id: w.id, label: w.name }))}
              variants={variants.map((v) => ({ id: v.id, label: v.sku ? `${v.label} (${v.sku})` : v.label }))}
            />
          )
        }
      />
      {result.rows.length === 0 ? (
        <EmptyState title="Belum ada transfer stok." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Nomor</TableHead>
                <TableHead>Rute</TableHead>
                <TableHead className="text-right">Unit</TableHead>
                <TableHead className="hidden sm:table-cell">Waktu</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((t) => (
                <TableRow key={t.id}>
                  <TableCell card="title" className="font-mono text-sm">{t.number}</TableCell>
                  <TableCell card="full">
                    <div className="text-sm">
                      {t.from} → {t.to}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {t.lineCount} produk{t.note && ` · ${t.note}`}
                    </div>
                  </TableCell>
                  <TableCell card="aside" className="text-right tabular-nums">
                    {formatNumber(t.units)}
                    <span className="text-xs text-muted-foreground md:hidden"> unit</span>
                  </TableCell>
                  <TableCell label="Waktu" className="hidden text-xs text-muted-foreground sm:table-cell">{formatDateTime(t.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath={`/t/${ctx.tenantSlug}/inventory/transfers`} />
    </div>
  );
}
