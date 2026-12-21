import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import { canAssignRole, PERMISSIONS, type Permission } from "@/server/modules/authorization/permissions";
import { listMembers } from "@/server/modules/tenancy/member.service";
import { AddMemberDialog, MemberActions } from "./member-dialogs";

export const metadata: Metadata = { title: "Anggota tim" };

const ROLE_LABEL = { OWNER: "Pemilik", ADMIN: "Admin", STAFF: "Staf" } as const;

export default function MembersPage({ params }: PageProps<"/t/[tenantSlug]/members">) {
  return (
    <Suspense fallback={<MembersSkeleton />}>
      <Members params={params} />
    </Suspense>
  );
}

async function Members({ params }: { params: PageProps<"/t/[tenantSlug]/members">["params"] }) {
  const { tenantSlug } = await params;
  const { ctx } = await requirePageTenant(tenantSlug);
  // The service enforces this too; here it only avoids rendering a broken page.
  if (!ctx.permissions.has("members.manage")) {
    return (
      <div>
        <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">Anggota tim</h1>
        <p className="mt-2 text-sm text-muted-foreground">Anda tidak memiliki akses untuk mengelola anggota tim.</p>
      </div>
    );
  }
  const members = await listMembers(ctx);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">Anggota tim</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Atur siapa saja yang dapat mengelola bisnis ini dan apa yang boleh mereka lakukan.
          </p>
        </div>
        <AddMemberDialog tenantId={ctx.tenantId} actorRole={ctx.role} />
      </header>

      <TableFrame>
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Peran</TableHead>
              <TableHead className="hidden md:table-cell">Akses</TableHead>
              <TableHead className="hidden sm:table-cell">Bergabung</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Tindakan</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => {
              const isSelf = m.userId === ctx.userId;
              const manageable = !isSelf && canAssignRole(ctx.role, m.role);
              return (
                <TableRow key={m.id}>
                  <TableCell card="title">
                    <div className="font-medium">
                      {m.name}
                      {isSelf && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(Anda)</span>}
                    </div>
                    <div className="text-xs break-all text-muted-foreground">{m.email}</div>
                  </TableCell>
                  <TableCell card="aside">
                    <Badge variant={m.role === "STAFF" ? "outline" : "secondary"}>{ROLE_LABEL[m.role]}</Badge>
                  </TableCell>
                  <TableCell label="Akses" className="hidden max-w-xs whitespace-normal text-xs text-muted-foreground md:table-cell">
                    {m.role === "STAFF"
                      ? m.permissions.length === 0
                        ? "Belum ada akses"
                        : m.permissions.map((p) => PERMISSIONS[p as Permission] ?? p).join(", ")
                      : m.role === "OWNER"
                        ? "Semua akses"
                        : "Semua akses kecuali domain dan pembayaran"}
                  </TableCell>
                  <TableCell label="Bergabung" className="hidden text-xs text-muted-foreground sm:table-cell">
                    {formatDateTime(m.joinedAt)}
                  </TableCell>
                  <TableCell card={manageable ? "actions" : "hidden"}>
                    {manageable && (
                      <MemberActions
                        tenantId={ctx.tenantId}
                        actorRole={ctx.role}
                        member={{ id: m.id, name: m.name, role: m.role, permissions: m.permissions }}
                      />
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableFrame>
    </div>
  );
}

function MembersSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}
