import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { SearchForm } from "@/components/app/search-form";
import { DeleteRecordButton, RecordDialog, type RecordField } from "@/components/forms/record-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatIndonesianPhone } from "@/lib/phone";
import { requirePageTenant } from "@/server/http/page-auth";
import { listCustomers, type CustomerView } from "@/server/modules/customers/customer.service";
import { pageQuery } from "@/server/modules/shared/schemas";
import { can } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Pelanggan" };

const FIELDS: RecordField[] = [
  { name: "name", label: "Nama", required: true },
  { name: "phone", label: "Nomor WhatsApp/HP", kind: "tel", placeholder: "0812-3456-7890", half: true },
  { name: "email", label: "Email", kind: "email", half: true },
  { name: "addressLine", label: "Alamat" },
  { name: "city", label: "Kota/Kabupaten", half: true },
  { name: "province", label: "Provinsi", half: true },
  { name: "postalCode", label: "Kode pos", half: true },
  { name: "notes", label: "Catatan", kind: "textarea" },
];

const toValues = (c: CustomerView | null) => ({
  name: c?.name ?? "",
  phone: c?.phone ? formatIndonesianPhone(c.phone) : "",
  email: c?.email ?? "",
  addressLine: c?.addressLine ?? "",
  city: c?.city ?? "",
  province: c?.province ?? "",
  postalCode: c?.postalCode ?? "",
  notes: c?.notes ?? "",
});

type Props = PageProps<"/t/[tenantSlug]/customers">;

export default function CustomersPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Customers {...props} />
    </Suspense>
  );
}

async function Customers({ params, searchParams }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "customers.view")) return <NoAccess title="Pelanggan" />;
  const query = pageQuery.parse(await searchParams);
  const result = await listCustomers(ctx, query);
  const endpoint = `/api/v1/tenants/${ctx.tenantId}/customers`;
  const manage = can(ctx, "customers.manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pelanggan"
        description="Data pelanggan bisnis Anda. Pembeli yang memesan lewat website otomatis tercatat di sini."
        actions={
          manage && (
            <RecordDialog
              title="Tambah pelanggan"
              fields={FIELDS}
              initial={toValues(null)}
              endpoint={endpoint}
              method="POST"
              trigger={{ label: "Tambah pelanggan" }}
              successMessage="Pelanggan ditambahkan."
            />
          )
        }
      />
      <SearchForm q={query.q} placeholder="Cari nama, email, atau nomor" />
      {result.rows.length === 0 ? (
        <EmptyState title={query.q ? "Tidak ada pelanggan yang cocok." : "Belum ada pelanggan."} />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead>Kontak</TableHead>
                <TableHead className="hidden md:table-cell">Kota</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">Tindakan</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell card="title" className="font-medium">{c.name}</TableCell>
                  <TableCell label="Kontak" className="text-sm">
                    {c.phone && (
                      <a className="block hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center" href={`https://wa.me/${c.phone}`} target="_blank" rel="noopener noreferrer">
                        {formatIndonesianPhone(c.phone)}
                      </a>
                    )}
                    {c.email && <span className="block text-xs text-muted-foreground">{c.email}</span>}
                    {!c.phone && !c.email && <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell label="Kota" className="hidden text-sm md:table-cell">{c.city ?? "—"}</TableCell>
                  <TableCell card={manage ? "actions" : "hidden"}>
                    {manage && (
                      <div className="flex justify-end">
                        <RecordDialog
                          title="Ubah pelanggan"
                          fields={FIELDS}
                          initial={toValues(c)}
                          endpoint={`${endpoint}/${c.id}`}
                          method="PUT"
                          trigger={{ label: `Ubah ${c.name}`, icon: "edit", compact: true }}
                          successMessage="Pelanggan disimpan."
                        />
                        <DeleteRecordButton
                          endpoint={`${endpoint}/${c.id}`}
                          title={`Hapus pelanggan "${c.name}"?`}
                          description="Data pelanggan disembunyikan dari daftar. Riwayat pesanan yang sudah ada tetap tersimpan."
                          label={`Hapus ${c.name}`}
                          successMessage="Pelanggan dihapus."
                        />
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath={`/t/${ctx.tenantSlug}/customers`} query={{ q: query.q }} />
    </div>
  );
}
