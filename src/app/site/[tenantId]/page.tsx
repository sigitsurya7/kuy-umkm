import type { Metadata } from "next";
import { Suspense } from "react";
import { ContactDetails, hasContactDetails } from "@/components/storefront/sections";
import { Container } from "@/components/storefront/parts";
import type { SiteVM } from "@/server/modules/storefront/storefront.service";
import { getSite } from "../cached";
import { WebsitePageView, websitePageMetadata } from "./shared";

type Props = PageProps<"/site/[tenantId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite((await params).tenantId);
  const home = site.published?.content.pages[0];
  // The layout already marks an unpublished site noindex.
  return home ? websitePageMetadata(site, home, "/") : { title: { absolute: site.business.name } };
}

export default function HomePage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Home params={params} />
    </Suspense>
  );
}

async function Home({ params }: { params: Props["params"] }) {
  const site = await getSite((await params).tenantId);
  const home = site.published?.content.pages[0];
  if (!home) return <Holding site={site} />;
  return <WebsitePageView site={site} page={home} />;
}

/** Shown on "/" until the first publish. Only real business details appear. */
function Holding({ site }: { site: SiteVM }) {
  const b = site.business;
  return (
    <Container className="max-w-2xl space-y-6 py-16">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{b.name}</h1>
        {b.tagline && <p className="text-lg text-neutral-700">{b.tagline}</p>}
        <p className="text-neutral-600">Situs ini sedang disiapkan.</p>
      </div>
      {hasContactDetails(site, true) && (
        <div className="rounded-[var(--store-radius)] border bg-white p-5">
          <ContactDetails site={site} showHours />
        </div>
      )}
    </Container>
  );
}
