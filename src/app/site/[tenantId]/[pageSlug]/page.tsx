import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { storefrontPaths } from "@/lib/storefront-paths";
import { getSite } from "../../cached";
import { WebsitePageView, websitePageMetadata } from "../shared";

/**
 * Custom website pages. The proxy only routes here for slugs in
 * websites.published_page_slugs, so notFound() is reached only when a
 * publish lands between routing and rendering.
 */
type Props = PageProps<"/site/[tenantId]/[pageSlug]">;

async function load(params: Props["params"]) {
  const { tenantId, pageSlug } = await params;
  const site = await getSite(tenantId);
  const page = site.published?.content.pages.find((p) => p.kind === "custom" && p.slug === pageSlug);
  return { site, page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, page } = await load(params);
  if (!page || page.kind !== "custom") return { robots: { index: false } };
  return websitePageMetadata(site, page, storefrontPaths.page(page.slug));
}

export default function CustomPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Props["params"] }) {
  const { site, page } = await load(params);
  if (!page) notFound();
  return <WebsitePageView site={site} page={page} />;
}
