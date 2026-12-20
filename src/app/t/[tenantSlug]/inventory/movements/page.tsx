import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requirePageTenant } from "@/server/http/page-auth";
import { movementListQuery } from "@/server/modules/inventory/schemas";
import { MOVEMENT_KIND_LABEL } from "@/server/modules/inventory/labels";
import { listMovements } from "@/server/modules/inventory/stock.service";
import { listWarehouses } from "@/server/modules/inventory/warehouse.service";
import { can } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Riwayat stok" };

type Props = PageProps<"/t/[tenantSlug]/inventory/movements">;

export default function MovementsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Movements {...props} />
    </Suspense>
  );
}

async function Movements({ params, searchParams }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "inventory.view")) return <NoAccess title="Riwayat stok" />;
  const query = movementListQuery.parse(await searchParams);
  const [result, warehouses] = await Promise.all([listMovements(ctx, query), listWarehouses(ctx)]);

  return (
    <div className="space-y-6">
      <PageHeader title="Riwayat stok" description="Setiap perubahan stok tercatat permanen dan tidak dapat diubah atau dihapus." />
      <form className="flex flex-wrap gap-2">
        {query.variantId && <input type="hidden" name="variantId" value={query.variantId} />}
        <NativeSelect name="warehouseId" defaultValue={query.warehouseId ?? ""} aria-label="Gudang" className="w-44">
          <option value="">Semua gudang</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="outline">
          Terapkan
        </Button>
      </form>
      {result.rows.length === 0 ? (
        <EmptyState title="Belum ada perubahan stok." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Waktu</TableHead>
                <TableHead>Produk</TableHead>
                <TableHead className="hidden md:table-cell">Jenis</TableHead>
                <TableHead className="text-right">Perubahan</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Stok setelah</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((m) => (
                <TableRow key={m.id}>
                  <TableCell label="Waktu" className="text-xs whitespace-nowrap text-muted-foreground max-md:order-last">{formatDateTime(m.createdAt)}</TableCell>
                  <TableCell card="title">
                    <div className="font-medium">{m.item}</div>
                    <div className="text-xs text-muted-foreground">
                      {m.warehouse}
                      {m.reason && ` · ${m.reason}`}
                      {m.actorName && ` · oleh ${m.actorName}`}
                    </div>
                  </TableCell>
                  <TableCell label="Jenis" className="hidden text-sm md:table-cell">{MOVEMENT_KIND_LABEL[m.kind]}</TableCell>
                  <TableCell card="aside" className={cn("text-right font-medium tabular-nums", m.quantity < 0 ? "text-destructive" : "text-primary")}>
                    {m.quantity > 0 ? "+" : "−"}
                    {formatNumber(Math.abs(m.quantity))}
                  </TableCell>
                  <TableCell label="Stok setelah" className="hidden text-right tabular-nums sm:table-cell">{formatNumber(m.onHandAfter)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        basePath={`/t/${ctx.tenantSlug}/inventory/movements`}
        query={{ warehouseId: query.warehouseId, variantId: query.variantId }}
      />
    </div>
  );
}
