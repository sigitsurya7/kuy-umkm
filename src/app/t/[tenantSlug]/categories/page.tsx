import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { DeleteRecordButton, RecordDialog, type RecordField } from "@/components/forms/record-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { storefrontPaths } from "@/lib/storefront-paths";
import { requirePageTenant } from "@/server/http/page-auth";
import { listCategories } from "@/server/modules/catalog/category.service";
import { can } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Kategori" };

const FIELDS: RecordField[] = [
  { name: "name", label: "Nama kategori", required: true },
  {
    name: "slug",
    label: "Alamat halaman",
    placeholder: "dibuat otomatis dari nama",
    description: "Jika diubah, alamat lama otomatis dialihkan.",
  },
  { name: "description", label: "Deskripsi", kind: "textarea" },
];

export default function CategoriesPage({ params }: PageProps<"/t/[tenantSlug]/categories">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Categories params={params} />
    </Suspense>
  );
}

async function Categories({ params }: { params: PageProps<"/t/[tenantSlug]/categories">["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "products.view")) return <NoAccess title="Kategori" />;
  const categories = await listCategories(ctx);
  const endpoint = `/api/v1/tenants/${ctx.tenantId}/categories`;
  const editable = can(ctx, "products.update");
  const deletable = can(ctx, "products.delete");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kategori"
        description="Kelompokkan produk agar mudah dicari pelanggan. Setiap kategori punya halaman sendiri di website."
        actions={
          can(ctx, "products.create") && (
            <RecordDialog
              title="Tambah kategori"
              fields={FIELDS}
              initial={{ name: "", slug: "", description: "" }}
              endpoint={endpoint}
              method="POST"
              trigger={{ label: "Tambah kategori" }}
              successMessage="Kategori ditambahkan."
            />
          )
        }
      />
      {categories.length === 0 ? (
        <EmptyState title="Belum ada kategori." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead className="hidden sm:table-cell">Alamat</TableHead>
                <TableHead className="text-right">Produk</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">Tindakan</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories.map((c) => (
                <TableRow key={c.id}>
                  <TableCell card="title">
                    <div className="font-medium">{c.name}</div>
                    {c.description && <div className="line-clamp-1 text-xs text-muted-foreground">{c.description}</div>}
                  </TableCell>
                  <TableCell label="Alamat" className="hidden font-mono text-xs text-muted-foreground sm:table-cell">{storefrontPaths.category(c.slug)}</TableCell>
                  <TableCell label="Produk" className="text-right tabular-nums">{c.productCount}</TableCell>
                  <TableCell card={editable || deletable ? "actions" : "hidden"}>
                    <div className="flex justify-end">
                      {editable && (
                        <RecordDialog
                          title="Ubah kategori"
                          fields={FIELDS}
                          initial={{ name: c.name, slug: c.slug, description: c.description ?? "" }}
                          endpoint={`${endpoint}/${c.id}`}
                          method="PATCH"
                          trigger={{ label: `Ubah ${c.name}`, icon: "edit", compact: true }}
                          successMessage="Kategori disimpan."
                        />
                      )}
                      {deletable && (
                          <DeleteRecordButton
                            endpoint={`${endpoint}/${c.id}`}
                            title={`Hapus kategori "${c.name}"?`}
                            description="Produk di dalamnya tidak ikut terhapus, hanya menjadi tanpa kategori."
                            label={`Hapus ${c.name}`}
                            successMessage="Kategori dihapus."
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
