import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenant } from "@/server/http/page-auth";
import { can } from "@/server/modules/tenancy/tenant-context";
import { getWebsite, getWebsiteEditorContext, listWebsiteRevisions } from "@/server/modules/website/website.service";
import { WebsiteEditor } from "./website-editor";

export const metadata: Metadata = { title: "Website" };

type Props = PageProps<"/t/[tenantSlug]/website">;

export default function WebsitePage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Website params={params} />
    </Suspense>
  );
}

async function Website({ params }: { params: Props["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "website.update")) return <NoAccess title="Website" />;
  const website = await getWebsite(ctx);
  const [editor, revisions] = [await getWebsiteEditorContext(ctx, website.content), await listWebsiteRevisions(ctx)];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Website"
        description="Susun halaman website dari bagian-bagian siap pakai. Perubahan disimpan sebagai draf dan baru tampil setelah diterbitkan."
      />
      <WebsiteEditor
        tenantId={ctx.tenantId}
        website={website}
        editor={editor}
        revisions={revisions.map((r) => ({ ...r, publishedAt: r.publishedAt.toISOString() }))}
        canPublish={can(ctx, "website.publish")}
      />
    </div>
  );
}
