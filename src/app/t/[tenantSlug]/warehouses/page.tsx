import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { RecordDialog, type RecordField } from "@/components/forms/record-dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { listWarehouses } from "@/server/modules/inventory/warehouse.service";
import { can } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Gudang" };

const FIELDS: RecordField[] = [
  { name: "code", label: "Kode", kind: "upper", required: true, placeholder: "UTAMA", half: true },
  { name: "name", label: "Nama gudang", required: true, placeholder: "Gudang utama", half: true },
  { name: "addressLine", label: "Alamat" },
  { name: "city", label: "Kota/Kabupaten" },
  { name: "isDefault", label: "Gudang utama", kind: "checkbox", description: "Dipakai sebagai gudang awal untuk stok dan pesanan." },
  { name: "isActive", label: "Aktif", kind: "checkbox", description: "Gudang yang masih menyimpan stok tidak dapat dinonaktifkan." },
];

export default function WarehousesPage({ params }: PageProps<"/t/[tenantSlug]/warehouses">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Warehouses params={params} />
    </Suspense>
  );
}

async function Warehouses({ params }: { params: PageProps<"/t/[tenantSlug]/warehouses">["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "warehouses.manage")) return <NoAccess title="Gudang" />;
  const warehouses = await listWarehouses(ctx);
  const endpoint = `/api/v1/tenants/${ctx.tenantId}/warehouses`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gudang"
        description="Lokasi penyimpanan stok, misalnya toko, gudang, atau rumah. Stok dicatat terpisah untuk setiap gudang."
        actions={
          <RecordDialog
            title="Tambah gudang"
            fields={FIELDS}
            initial={{ code: "", name: "", addressLine: "", city: "", isDefault: warehouses.length === 0, isActive: true }}
            endpoint={endpoint}
            method="POST"
            trigger={{ label: "Tambah gudang" }}
            successMessage="Gudang ditambahkan."
          />
        }
      />
      {warehouses.length === 0 ? (
        <EmptyState title="Belum ada gudang.">Tambahkan minimal satu gudang sebelum mencatat stok.</EmptyState>
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Gudang</TableHead>
                <TableHead className="hidden sm:table-cell">Lokasi</TableHead>
                <TableHead className="text-right">Unit di gudang</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Tindakan</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {warehouses.map((w) => (
                <TableRow key={w.id} className={w.isActive ? undefined : "text-muted-foreground"}>
                  <TableCell card="title">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{w.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{w.code}</span>
                      {w.isDefault && <Badge variant="secondary">Utama</Badge>}
                      {!w.isActive && <Badge variant="outline">Nonaktif</Badge>}
                    </div>
                  </TableCell>
                  <TableCell label="Lokasi" className="hidden text-sm sm:table-cell">{[w.addressLine, w.city].filter(Boolean).join(", ") || "—"}</TableCell>
                  <TableCell label="Unit di gudang" className="text-right tabular-nums">{formatNumber(w.unitsOnHand)}</TableCell>
                  <TableCell card="actions">
                    <RecordDialog
                      title="Ubah gudang"
                      fields={FIELDS}
                      initial={{
                        code: w.code,
                        name: w.name,
                        addressLine: w.addressLine ?? "",
                        city: w.city ?? "",
                        isDefault: w.isDefault,
                        isActive: w.isActive,
                      }}
                      endpoint={`${endpoint}/${w.id}`}
                      method="PUT"
                      trigger={{ label: `Ubah ${w.name}`, icon: "edit", compact: true }}
                      successMessage="Gudang disimpan."
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
    </div>
  );
}
