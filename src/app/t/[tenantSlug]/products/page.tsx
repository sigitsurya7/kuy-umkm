import { ImageIcon, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { SearchForm } from "@/components/app/search-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, tableRowLinkClass } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatNumber, formatRupiah } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { listProducts } from "@/server/modules/catalog/product.service";
import { productListQuery } from "@/server/modules/catalog/schemas";
import { can } from "@/server/modules/tenancy/tenant-context";
import { PRODUCT_STATUS_LABEL, PRODUCT_TYPE_LABEL } from "./labels";

export const metadata: Metadata = { title: "Produk" };

type Props = PageProps<"/t/[tenantSlug]/products">;

export default function ProductsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Products {...props} />
    </Suspense>
  );
}

async function Products({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { ctx } = await requirePageTenant(tenantSlug);
  if (!can(ctx, "products.view")) return <NoAccess title="Produk" />;
  const query = productListQuery.parse(await searchParams);
  const result = await listProducts(ctx, query);
  const base = `/t/${ctx.tenantSlug}/products`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produk"
        description="Barang, jasa, dan produk digital yang Anda jual."
        actions={
          can(ctx, "products.create") && (
            <Link href={`${base}/new`} className={buttonVariants()}>
              <Plus />
              Tambah produk
            </Link>
          )
        }
      />
      <SearchForm q={query.q} placeholder="Cari nama atau SKU">
        <NativeSelect name="status" defaultValue={query.status ?? ""} aria-label="Status" className="w-40">
          <option value="">Semua status</option>
          {Object.entries(PRODUCT_STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </NativeSelect>
      </SearchForm>

      {result.rows.length === 0 ? (
        <EmptyState title={query.q || query.status ? "Tidak ada produk yang cocok." : "Belum ada produk."}>
          {!query.q && !query.status && "Tambahkan produk pertama Anda agar bisa tampil di website."}
        </EmptyState>
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Produk</TableHead>
                <TableHead className="hidden sm:table-cell">Status</TableHead>
                <TableHead className="text-right">Harga</TableHead>
                <TableHead className="hidden text-right md:table-cell">Stok tersedia</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((p) => (
                <TableRow key={p.id}>
                  <TableCell card="title">
                    <Link href={`${base}/${p.id}`} className={cn("flex items-center gap-3 hover:underline", tableRowLinkClass)}>
                      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
                        {p.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- already-resized tenant media
                          <img src={p.thumbnailUrl} alt="" className="size-full object-cover" />
                        ) : (
                          <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium max-md:line-clamp-2 max-md:whitespace-normal">{p.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {PRODUCT_TYPE_LABEL[p.type]}
                          {p.categoryName && ` · ${p.categoryName}`}
                          {p.variantCount > 1 && ` · ${p.variantCount} varian`}
                        </span>
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell label="Status" className="hidden sm:table-cell">
                    <Badge variant={p.status === "PUBLISHED" ? "secondary" : "outline"}>{PRODUCT_STATUS_LABEL[p.status]}</Badge>
                  </TableCell>
                  <TableCell label="Harga" className="text-right tabular-nums">
                    {p.priceMin === p.priceMax ? formatRupiah(p.priceMin) : `${formatRupiah(p.priceMin)} – ${formatRupiah(p.priceMax)}`}
                  </TableCell>
                  <TableCell label="Stok tersedia" className="hidden text-right tabular-nums md:table-cell">
                    {p.available === null ? <span className="text-muted-foreground">Tidak dilacak</span> : formatNumber(p.available)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath={base} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
