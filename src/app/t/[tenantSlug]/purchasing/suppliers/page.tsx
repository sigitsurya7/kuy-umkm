import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { DeleteRecordButton, RecordDialog, type RecordField } from "@/components/forms/record-dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePageTenant } from "@/server/http/page-auth";
import { listSuppliers, type SupplierView } from "@/server/modules/inventory/supplier.service";
import { can } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Pemasok" };

const FIELDS: RecordField[] = [
  { name: "name", label: "Nama pemasok", required: true },
  { name: "contactName", label: "Nama kontak", half: true },
  { name: "phone", label: "Telepon", kind: "tel", half: true },
  { name: "email", label: "Email", kind: "email" },
  { name: "address", label: "Alamat", kind: "textarea" },
  { name: "notes", label: "Catatan", kind: "textarea" },
  { name: "isActive", label: "Aktif", kind: "checkbox", description: "Pemasok nonaktif tidak bisa dipilih di pesanan pembelian baru." },
];

const toValues = (s: SupplierView | null) => ({
  name: s?.name ?? "",
  contactName: s?.contactName ?? "",
  phone: s?.phone ?? "",
  email: s?.email ?? "",
  address: s?.address ?? "",
  notes: s?.notes ?? "",
  isActive: s?.isActive ?? true,
});

export default function SuppliersPage({ params }: PageProps<"/t/[tenantSlug]/purchasing/suppliers">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Suppliers params={params} />
    </Suspense>
  );
}

async function Suppliers({ params }: { params: PageProps<"/t/[tenantSlug]/purchasing/suppliers">["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "purchasing.manage")) return <NoAccess title="Pemasok" />;
  const suppliers = await listSuppliers(ctx);
  const endpoint = `/api/v1/tenants/${ctx.tenantId}/suppliers`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pemasok"
        actions={
          <RecordDialog
            title="Tambah pemasok"
            fields={FIELDS}
            initial={toValues(null)}
            endpoint={endpoint}
            method="POST"
            trigger={{ label: "Tambah pemasok" }}
            successMessage="Pemasok ditambahkan."
          />
        }
      />
      {suppliers.length === 0 ? (
        <EmptyState title="Belum ada pemasok." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Pemasok</TableHead>
                <TableHead className="hidden sm:table-cell">Kontak</TableHead>
                <TableHead className="text-right">Pesanan</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">Tindakan</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {suppliers.map((s) => (
                <TableRow key={s.id} className={s.isActive ? undefined : "text-muted-foreground"}>
                  <TableCell card="title">
                    <span className="font-medium">{s.name}</span>
                    {!s.isActive && (
                      <Badge variant="outline" className="ml-2">
                        Nonaktif
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell label="Kontak" className="hidden text-sm sm:table-cell">
                    {[s.contactName, s.phone, s.email].filter(Boolean).join(" · ") || "—"}
                  </TableCell>
                  <TableCell label="Pesanan" className="text-right tabular-nums">{s.purchaseOrderCount}</TableCell>
                  <TableCell card="actions">
                    <div className="flex justify-end">
                      <RecordDialog
                        title="Ubah pemasok"
                        fields={FIELDS}
                        initial={toValues(s)}
                        endpoint={`${endpoint}/${s.id}`}
                        method="PUT"
                        trigger={{ label: `Ubah ${s.name}`, icon: "edit", compact: true }}
                        successMessage="Pemasok disimpan."
                      />
                      {s.purchaseOrderCount === 0 && (
                        <DeleteRecordButton
                          endpoint={`${endpoint}/${s.id}`}
                          title={`Hapus pemasok "${s.name}"?`}
                          description="Pemasok tanpa riwayat pembelian akan dihapus permanen."
                          label={`Hapus ${s.name}`}
                          successMessage="Pemasok dihapus."
                        />
                      )}
                    </div>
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
