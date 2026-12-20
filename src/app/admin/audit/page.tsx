import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { requirePageAdmin } from "@/server/http/page-auth";
import { listAuditEvents } from "@/server/modules/platform/audit-log.service";
import { auditListQuery } from "@/server/modules/platform/schemas";

export const metadata: Metadata = { title: "Log audit" };

type Props = PageProps<"/admin/audit">;

const ACTOR: Record<string, string> = { USER: "Pengguna", PLATFORM_ADMIN: "Admin platform", SYSTEM: "Sistem" };

export default function AuditPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Audit {...props} />
    </Suspense>
  );
}

async function Audit({ searchParams }: Props) {
  const { admin } = await requirePageAdmin();
  const query = auditListQuery.parse(await searchParams);
  const result = await listAuditEvents(admin, query);
  return (
    <div className="space-y-6">
      <PageHeader title="Log audit" description="Semua kejadian penting di platform, terbaru di atas. Log ini tidak dapat diubah atau dihapus." />
      <form className="flex flex-wrap gap-2">
        {query.tenantId && <input type="hidden" name="tenantId" value={query.tenantId} />}
        <Input name="action" defaultValue={query.action} placeholder="Awalan aksi, mis. tenant." aria-label="Awalan aksi" className="max-w-xs" />
        <NativeSelect name="actorType" defaultValue={query.actorType ?? ""} aria-label="Pelaku" className="w-44">
          <option value="">Semua pelaku</option>
          <option value="USER">Pengguna</option>
          <option value="PLATFORM_ADMIN">Admin platform</option>
          <option value="SYSTEM">Sistem</option>
        </NativeSelect>
        <Button type="submit" variant="outline">
          Saring
        </Button>
        {query.tenantId && (
          <Link href="/admin/audit" className="self-center text-sm text-muted-foreground hover:underline">
            Hapus saringan bisnis
          </Link>
        )}
      </form>
      {result.rows.length === 0 ? (
        <EmptyState title="Tidak ada kejadian yang cocok." />
      ) : (
        <ol className="divide-y rounded-xl border md:rounded-lg">
          {result.rows.map((r) => (
            <li key={r.id} className="space-y-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <code className="font-medium">{r.action}</code>
                <time dateTime={r.createdAt.toISOString()} className="text-xs text-muted-foreground">
                  {formatDateTime(r.createdAt)}
                </time>
              </div>
              <div className="text-xs break-words text-muted-foreground">
                {ACTOR[r.actorType]}
                {r.actorEmail && ` · ${r.actorEmail}`}
                {r.tenant && (
                  <>
                    {" · "}
                    <Link href={`/admin/tenants/${r.tenant.id}`} className="hover:underline max-md:-my-3 max-md:inline-block max-md:py-3 max-md:font-medium max-md:text-foreground">
                      {r.tenant.slug}
                    </Link>
                  </>
                )}
                {r.entityType && ` · ${r.entityType}`}
                {r.ipAddress && ` · IP ${r.ipAddress}`}
              </div>
              {r.metadata && typeof r.metadata === "object" && Object.keys(r.metadata).length > 0 && (
                <pre className="overflow-x-auto rounded bg-muted px-2 py-1 text-xs max-md:break-all max-md:whitespace-pre-wrap">{JSON.stringify(r.metadata)}</pre>
              )}
            </li>
          ))}
        </ol>
      )}
      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        basePath="/admin/audit"
        query={{ tenantId: query.tenantId, actorType: query.actorType, action: query.action }}
      />
      {result.totalCapped && <p className="text-xs text-muted-foreground">Jumlah dibatasi 10.000; persempit saringan untuk melihat kejadian lebih lama.</p>}
    </div>
  );
}
