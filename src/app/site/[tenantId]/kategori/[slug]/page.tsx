import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Container, JsonLdScript, ProductGrid } from "@/components/storefront/parts";
import { storefrontPaths } from "@/lib/storefront-paths";
import { breadcrumbJsonLd, metaDescription, pageTitle, serializeJsonLd } from "@/server/modules/seo/seo";
import { getCategory, getProductCards, getSite } from "../../../cached";
import { Breadcrumbs, Pager, pagedPath, parsePageParam } from "../../shared";

type Props = PageProps<"/site/[tenantId]/kategori/[slug]">;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { tenantId, slug } = await params;
  const [site, category] = await Promise.all([getSite(tenantId), getCategory(tenantId, slug)]);
  if (!category) return { robots: { index: false } };
  const page = parsePageParam((await searchParams).halaman);
  const path = storefrontPaths.category(category.slug);
  // Empty categories are reachable but thin: kept out of the index (and the sitemap).
  const empty = (await getProductCards(tenantId, category.id, 1)).total === 0;
  return {
    title: { absolute: pageTitle(site.business.name, page && page > 1 ? `${category.name} (halaman ${page})` : category.name) },
    description: metaDescription(category.description, `${category.name} dari ${site.business.name}.`),
    ...(page === null || empty ? { robots: { index: false, follow: true } } : { alternates: { canonical: pagedPath(path, page) } }),
  };
}

export default function CategoryPage(props: Props) {
  return (
    <Suspense fallback={null}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: Props) {
  const { tenantId, slug } = await params;
  const page = parsePageParam((await searchParams).halaman);
  const [site, category] = await Promise.all([getSite(tenantId), getCategory(tenantId, slug)]);
  if (!category) notFound();
  const result = page ? await getProductCards(tenantId, category.id, page) : null;
  const crumbs = [
    { name: "Beranda", path: storefrontPaths.home() },
    { name: "Produk", path: storefrontPaths.products() },
    { name: category.name, path: storefrontPaths.category(category.slug) },
  ];
  return (
    <Container className="space-y-6 py-10">
      <JsonLdScript json={serializeJsonLd([breadcrumbJsonLd(crumbs, site.origin)])} />
      <Breadcrumbs items={crumbs} />
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{category.name}</h1>
        {category.description && <p className="max-w-3xl whitespace-pre-line text-neutral-700">{category.description}</p>}
      </div>
      {result && result.cards.length > 0 ? (
        <>
          <ProductGrid cards={result.cards} />
          <Pager path={storefrontPaths.category(category.slug)} page={result.page} pageCount={result.pageCount} />
        </>
      ) : (
        <p className="text-neutral-600">{result?.total ? "Halaman ini kosong." : "Belum ada produk di kategori ini."}</p>
      )}
    </Container>
  );
}
