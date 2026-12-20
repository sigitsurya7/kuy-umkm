import type { Metadata } from "next";
import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageUser } from "@/server/http/page-auth";
import { loadAdminContext } from "@/server/modules/platform/admin-context";
import { listMembershipsForUser } from "@/server/modules/tenancy/tenant-context";

export const metadata: Metadata = { title: "Pilih bisnis" };

const ROLE_LABEL = { OWNER: "Pemilik", ADMIN: "Admin", STAFF: "Staf" } as const;

export default function BusinessPickerPage() {
  return (
    <>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Bisnis Anda</h1>
          <p className="mt-1 text-sm text-muted-foreground">Pilih bisnis yang ingin dikelola.</p>
        </div>
        <Link href="/dashboard/new" className={buttonVariants({ variant: "outline" })}>
          <Plus />
          Bisnis baru
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <BusinessList />
      </Suspense>
    </>
  );
}

async function BusinessList() {
  const user = await requirePageUser();
  const tenants = await listMembershipsForUser(user.id);
  const admin = await loadAdminContext(user.id);
  if (tenants.length === 0 && !admin) redirect("/dashboard/new");

  return (
    <>
      {admin && (
        <Link href="/admin" className="mt-6 flex items-center gap-3 rounded-lg border bg-neutral-900 px-4 py-3.5 text-neutral-100 hover:bg-neutral-800">
          <span className="flex-1 font-medium">Admin platform</span>
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
      {tenants.length > 0 && (
        <ul className="mt-6 divide-y overflow-hidden rounded-lg border bg-background">
          {tenants.map((t) => (
            <li key={t.tenantId}>
              {t.suspended ? (
                <div className="flex items-center gap-3 px-4 py-3.5 text-muted-foreground">
                  <BusinessLabel name={t.name} slug={t.slug} />
                  <Badge variant="destructive">Ditangguhkan</Badge>
                </div>
              ) : (
                <Link
                  href={`/t/${t.slug}`}
                  className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                >
                  <BusinessLabel name={t.name} slug={t.slug} />
                  <Badge variant="secondary">{ROLE_LABEL[t.role]}</Badge>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function BusinessLabel({ name, slug }: { name: string; slug: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="truncate font-medium">{name}</div>
      <div className="truncate text-xs text-muted-foreground">{slug}</div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="mt-6 space-y-px overflow-hidden rounded-lg border bg-background">
      {[0, 1].map((i) => (
        <div key={i} className="px-4 py-3.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-2 h-3 w-24" />
        </div>
      ))}
    </div>
  );
}
