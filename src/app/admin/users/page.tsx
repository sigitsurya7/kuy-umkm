import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { SearchForm } from "@/components/app/search-form";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { requirePageAdmin } from "@/server/http/page-auth";
import { canAdmin } from "@/server/modules/platform/admin-context";
import { userListQuery } from "@/server/modules/platform/schemas";
import { listUsers } from "@/server/modules/platform/users.service";
import { AdminAction } from "../admin-action";

export const metadata: Metadata = { title: "Pengguna" };

type Props = PageProps<"/admin/users">;

export default function UsersPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Users {...props} />
    </Suspense>
  );
}

async function Users({ searchParams }: Props) {
  const { admin } = await requirePageAdmin();
  const query = userListQuery.parse(await searchParams);
  const result = await listUsers(admin, query);
  const manage = canAdmin(admin, "manage");
  return (
    <div className="space-y-6">
      <PageHeader title="Pengguna" description="Akun yang terdaftar di platform. Menonaktifkan akun langsung mengakhiri semua sesinya." />
      <SearchForm q={query.q} placeholder="Cari nama atau email">
        <NativeSelect name="status" defaultValue={query.status ?? ""} aria-label="Status" className="w-40">
          <option value="">Semua status</option>
          <option value="ACTIVE">Aktif</option>
          <option value="DISABLED">Nonaktif</option>
        </NativeSelect>
      </SearchForm>
      {result.rows.length === 0 ? (
        <EmptyState title="Tidak ada pengguna yang cocok." />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Pengguna</TableHead>
                <TableHead className="hidden md:table-cell">Bisnis</TableHead>
                <TableHead className="hidden lg:table-cell">Masuk terakhir</TableHead>
                <TableHead className="w-32">
                  <span className="sr-only">Tindakan</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((u) => (
                <TableRow key={u.id}>
                  <TableCell card="title">
                    <span className="font-medium">{u.name}</span>
                    <span className="block text-xs break-all text-muted-foreground">{u.email}</span>
                    <span className="mt-1 flex gap-1">
                      {u.platformRole && <Badge variant="secondary">{u.platformRole === "SUPER_ADMIN" ? "Super admin" : "Dukungan"}</Badge>}
                      {u.status === "DISABLED" && <Badge variant="destructive">Nonaktif</Badge>}
                    </span>
                  </TableCell>
                  <TableCell label="Bisnis" className="hidden text-sm md:table-cell">
                    {u.memberships.length === 0
                      ? "—"
                      : u.memberships.map((m) => (
                          <Link key={m.tenantId} href={`/admin/tenants/${m.tenantId}`} className="block hover:underline max-md:py-2.5">
                            {m.slug} <span className="text-xs text-muted-foreground">({m.role.toLowerCase()})</span>
                          </Link>
                        ))}
                  </TableCell>
                  <TableCell label="Masuk terakhir" className="hidden text-sm text-muted-foreground lg:table-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Belum pernah"}</TableCell>
                  <TableCell card={manage && !u.platformRole && u.id !== admin.userId ? "actions" : "hidden"}>
                    {manage && !u.platformRole && u.id !== admin.userId && (
                      <div className="flex justify-end">
                        {u.status === "ACTIVE" ? (
                          <AdminAction
                            endpoint={`/api/v1/admin/users/${u.id}/status`}
                            method="PUT"
                            body={{ status: "DISABLED" }}
                            size="sm"
                            label="Nonaktifkan"
                            title={`Nonaktifkan ${u.email}?`}
                            description="Semua sesi akun ini diakhiri dan akun tidak bisa masuk. Keanggotaan bisnisnya tetap tersimpan."
                            submit="Nonaktifkan"
                            done="Akun dinonaktifkan."
                            askReason
                            destructive
                          />
                        ) : (
                          <AdminAction
                            endpoint={`/api/v1/admin/users/${u.id}/status`}
                            method="PUT"
                            body={{ status: "ACTIVE" }}
                            size="sm"
                            label="Aktifkan"
                            title={`Aktifkan kembali ${u.email}?`}
                            description="Akun ini dapat masuk lagi dengan keanggotaan bisnis yang sama."
                            submit="Aktifkan"
                            done="Akun diaktifkan."
                            askReason
                          />
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableFrame>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} basePath="/admin/users" query={{ q: query.q, status: query.status }} />
    </div>
  );
}
