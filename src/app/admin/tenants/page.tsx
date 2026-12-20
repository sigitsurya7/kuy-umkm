import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { SearchForm } from "@/components/app/search-form";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, tableRowLinkClass } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatDateTime, formatNumber } from "@/lib/format";
import { requirePageAdmin } from "@/server/http/page-auth";
import { tenantListQuery } from "@/server/modules/platform/schemas";
import { listTenants } from "@/server/modules/platform/tenants.service";

export const metadata: Metadata = { title: "Bisnis" };

type Props = PageProps<"/admin/tenants">;

export default function TenantsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Tenants {...props} />
    </Suspense>
  );
}

async function Tenants({ searchParams }: Props) {
  const { admin } = await requirePageAdmin();
  const query = tenantListQuery.parse(await searchParams);
  const result = await listTenants(admin, query);
  return (
    <div className="space-y-6">
      <PageHeader title="Bisnis" description="Semua bisnis di platform. Cari berdasarkan nama, alamat toko, domain, atau email pemilik." />
      <SearchForm q={query.q} placeholder="Cari bisnis">
        <NativeSelect name="status" defaultValue={query.status ?? ""} aria-label="Status" className="w-40">
          <option value="">Semua status</option>
          <option value="ACTIVE">Aktif</option>
          <option value="SUSPENDED">Ditangguhkan</option>
        </NativeSelect>
      </SearchForm>
      {result.rows.length === 0 ? (
        <EmptyState title="Tidak ada bisnis yang cocok." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Bisnis</TableHead>
                <TableHead className="hidden md:table-cell">Pemilik</TableHead>
                <TableHead>Paket</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Produk</TableHead>
                <TableHead className="hidden lg:table-cell">Dibuat</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((t) => (
                <TableRow key={t.id}>
                  <TableCell card="title">
                    <Link href={`/admin/tenants/${t.id}`} className={cn("font-medium hover:underline", tableRowLinkClass)}>
                      {t.name}
                    </Link>
                    <span className="block text-xs break-all text-muted-foreground">{t.primaryHostname ?? t.slug}</span>
                    {t.status === "SUSPENDED" && (
                      <Badge variant="destructive" className="mt-1">
                        Ditangguhkan
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell label="Pemilik" className="hidden text-sm break-all md:table-cell">{t.ownerEmail ?? "—"}</TableCell>
                  <TableCell card="aside" className="text-sm">{t.planName ?? "—"}</TableCell>
                  <TableCell label="Produk" className="hidden text-right tabular-nums lg:table-cell">{formatNumber(t.productCount)}</TableCell>
                  <TableCell label="Dibuat" className="hidden text-sm text-muted-foreground lg:table-cell">{formatDateTime(t.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath="/admin/tenants" query={{ q: query.q, status: query.status }} />
    </div>
  );
}
