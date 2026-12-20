import type { Metadata } from "next";
import { Suspense } from "react";
import { Container, ProductGrid } from "@/components/storefront/parts";
import { storefrontPaths } from "@/lib/storefront-paths";
import { metaDescription, pageTitle } from "@/server/modules/seo/seo";
import { getProductCards, getSite } from "../../cached";
import { Pager, pagedPath, parsePageParam } from "../shared";

type Props = PageProps<"/site/[tenantId]/produk">;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const site = await getSite((await params).tenantId);
  const page = parsePageParam((await searchParams).halaman);
  const b = site.business;
  const title = pageTitle(b.name, page && page > 1 ? `Produk (halaman ${page})` : "Produk");
  return {
    title: { absolute: title },
    description: metaDescription(`Daftar produk dari ${b.name}.`, b.tagline),
    // Invalid page numbers render an empty listing that must not be indexed.
    ...(page === null ? { robots: { index: false, follow: true } } : { alternates: { canonical: pagedPath(storefrontPaths.products(), page) } }),
  };
}

export default function ProductsPage(props: Props) {
  return (
    <Suspense fallback={null}>
      <Listing {...props} />
    </Suspense>
  );
}

async function Listing({ params, searchParams }: Props) {
  const tenantId = (await params).tenantId;
  const page = parsePageParam((await searchParams).halaman);
  const site = await getSite(tenantId);
  const result = page ? await getProductCards(tenantId, null, page) : null;
  const categories = site.categories.filter((c) => c.productCount > 0);
  return (
    <Container className="space-y-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Produk</h1>
      {categories.length > 0 && (
        <nav aria-label="Kategori">
          <ul className="flex flex-wrap gap-2 text-sm">
            {categories.map((c) => (
              <li key={c.id}>
                <a href={storefrontPaths.category(c.slug)} className="inline-block rounded-full border bg-white px-3 py-1 hover:border-[var(--store-accent)]">
                  {c.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {result && result.cards.length > 0 ? (
        <>
          <ProductGrid cards={result.cards} />
          <Pager path={storefrontPaths.products()} page={result.page} pageCount={result.pageCount} />
        </>
      ) : (
        <p className="text-neutral-600">{result?.total ? "Halaman ini kosong." : "Belum ada produk yang ditampilkan."}</p>
      )}
    </Container>
  );
}
