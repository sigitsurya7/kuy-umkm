import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { SearchForm } from "@/components/app/search-form";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, tableRowLinkClass } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requirePageTenant } from "@/server/http/page-auth";
import { stockListQuery } from "@/server/modules/inventory/schemas";
import { listStock } from "@/server/modules/inventory/stock.service";
import { listWarehouses } from "@/server/modules/inventory/warehouse.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { AdjustStockDialog } from "./inventory-dialogs";

export const metadata: Metadata = { title: "Stok" };

type Props = PageProps<"/t/[tenantSlug]/inventory">;

export default function StockPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Stock {...props} />
    </Suspense>
  );
}

async function Stock({ params, searchParams }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "inventory.view")) return <NoAccess title="Stok" />;
  const query = stockListQuery.parse(await searchParams);
  const [result, warehouses] = await Promise.all([listStock(ctx, query), listWarehouses(ctx, { activeOnly: true })]);
  const options = warehouses.map((w) => ({ id: w.id, label: w.name }));
  const defaultWarehouse = query.warehouseId ?? warehouses.find((w) => w.isDefault)?.id ?? warehouses[0]?.id;
  const canAdjust = can(ctx, "inventory.adjust") && defaultWarehouse !== undefined;

  if (warehouses.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Stok" />
        <EmptyState title="Belum ada gudang aktif.">
          {can(ctx, "warehouses.manage") ? (
            <Link href={`/t/${ctx.tenantSlug}/warehouses`} className={cn(buttonVariants({ variant: "outline" }), "mt-3")}>
              Tambah gudang
            </Link>
          ) : (
            "Minta pemilik bisnis menambahkan gudang."
          )}
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stok"
        description="Tersedia = stok di gudang dikurangi stok yang sedang dipesan dan belum dibayar."
      />
      <SearchForm q={query.q} placeholder="Cari produk atau SKU">
        <NativeSelect name="warehouseId" defaultValue={query.warehouseId ?? ""} aria-label="Gudang" className="w-44">
          <option value="">Semua gudang</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </NativeSelect>
      </SearchForm>
      {result.rows.length === 0 ? (
        <EmptyState title={query.q ? "Tidak ada produk yang cocok." : "Belum ada produk dengan stok dilacak."}>
          {!query.q && "Aktifkan “Lacak stok produk ini” pada produk barang."}
        </EmptyState>
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Produk</TableHead>
                <TableHead className="text-right">Di gudang</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Dipesan</TableHead>
                <TableHead className="text-right">Tersedia</TableHead>
                {canAdjust && (
                  <TableHead className="w-12">
                    <span className="sr-only">Tindakan</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((r) => {
                const label = r.variantTitle ? `${r.productName} — ${r.variantTitle}` : r.productName;
                return (
                  <TableRow key={r.variantId}>
                    <TableCell card="title">
                      <Link href={`/t/${ctx.tenantSlug}/inventory/movements?variantId=${r.variantId}`} className={cn("font-medium hover:underline", tableRowLinkClass)}>
                        {label}
                      </Link>
                      {r.sku && <div className="font-mono text-xs text-muted-foreground">{r.sku}</div>}
                    </TableCell>
                    <TableCell label="Di gudang" className="text-right tabular-nums">{formatNumber(r.onHand)}</TableCell>
                    <TableCell label="Dipesan" className="hidden text-right tabular-nums sm:table-cell">{formatNumber(r.reserved)}</TableCell>
                    <TableCell label="Tersedia" className={cn("text-right font-medium tabular-nums", r.available <= 0 && "text-destructive")}>
                      {formatNumber(r.available)}
                    </TableCell>
                    {canAdjust && (
                      <TableCell card="actions">
                        <AdjustStockDialog tenantId={ctx.tenantId} warehouses={options} variant={{ id: r.variantId, label }} defaultWarehouseId={defaultWarehouse} />
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        basePath={`/t/${ctx.tenantSlug}/inventory`}
        query={{ q: query.q, warehouseId: query.warehouseId }}
      />
    </div>
  );
}
