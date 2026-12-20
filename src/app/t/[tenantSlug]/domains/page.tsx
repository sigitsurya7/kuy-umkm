import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenant } from "@/server/http/page-auth";
import { getDomainSettings } from "@/server/modules/domains/domain.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { DomainManager } from "./domain-manager";

export const metadata: Metadata = { title: "Domain" };

type Props = PageProps<"/t/[tenantSlug]/domains">;

export default function DomainsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Domains {...props} />
    </Suspense>
  );
}

async function Domains({ params }: Props) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "domains.manage")) return <NoAccess title="Domain" />;
  const { domains, targets, customDomainIncluded } = await getDomainSettings(ctx);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Domain"
        description="Alamat website Anda. Subdomain platform selalu aktif; domain sendiri aktif setelah kepemilikannya terbukti lewat DNS. Domain utama dipakai untuk tautan kanonis dan sitemap, alamat lain dialihkan ke sana."
      />
      <DomainManager
        endpoint={`/api/v1/tenants/${ctx.tenantId}/domains`}
        domains={domains.map((d) => ({ ...d, verifiedAt: d.verifiedAt?.toISOString() ?? null, lastCheckedAt: d.lastCheckedAt?.toISOString() ?? null }))}
        targets={targets}
        entitled={customDomainIncluded}
      />
    </div>
  );
}
