import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { loadOr404, requirePageTenant } from "@/server/http/page-auth";
import { COUNT_STATUS_LABEL } from "@/server/modules/inventory/labels";
import { getCount } from "@/server/modules/inventory/count.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { CountSheet } from "./count-sheet";

export const metadata: Metadata = { title: "Stok opname" };

type Props = PageProps<"/t/[tenantSlug]/inventory/counts/[countId]">;

export default function CountPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Count params={params} />
    </Suspense>
  );
}

async function Count({ params }: { params: Props["params"] }) {
  const { tenantSlug, countId } = await params;
  const { ctx } = await requirePageTenant(tenantSlug);
  if (!can(ctx, "inventory.view")) return <NoAccess title="Stok opname" />;
  const count = await loadOr404(countId, (id) => getCount(ctx, id));
  const editable = count.status === "DRAFT" && can(ctx, "inventory.adjust");

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Stok opname ${count.number}`}
        description={
          <>
            {count.warehouseName} · dibuat {formatDateTime(count.createdAt)}
            {count.postedAt && ` · diposting ${formatDateTime(count.postedAt)}`}
            {count.note && ` · ${count.note}`}
          </>
        }
        actions={<Badge variant="outline">{COUNT_STATUS_LABEL[count.status]}</Badge>}
      />
      <CountSheet tenantId={ctx.tenantId} countId={count.id} lines={count.lines} editable={editable} />
    </div>
  );
}
