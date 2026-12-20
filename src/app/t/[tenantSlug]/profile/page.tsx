import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenant } from "@/server/http/page-auth";
import { getBusinessProfile } from "@/server/modules/business/profile.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profil bisnis" };

export default function ProfilePage({ params }: PageProps<"/t/[tenantSlug]/profile">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Profile params={params} />
    </Suspense>
  );
}

async function Profile({ params }: { params: PageProps<"/t/[tenantSlug]/profile">["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "business.update")) return <NoAccess title="Profil bisnis" />;
  const profile = await getBusinessProfile(ctx);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil bisnis"
        description="Identitas bisnis yang tampil di website, hasil pencarian, dan jawaban asisten AI. Isi sesuai keadaan sebenarnya."
      />
      <ProfileForm tenantId={ctx.tenantId} profile={profile} />
    </div>
  );
}
