import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToCart } from "@/components/storefront/cart/add-to-cart";
import { Container, JsonLdScript, StoreButton, StoreImage, priceLabel, whatsappUrl } from "@/components/storefront/parts";
import { formatNumber, formatRupiah } from "@/lib/format";
import { storefrontPaths } from "@/lib/storefront-paths";
import { absoluteUrl, breadcrumbJsonLd, metaDescription, pageTitle, productJsonLd, serializeJsonLd } from "@/server/modules/seo/seo";
import { getCheckoutAvailability, getProduct, getSite } from "../../../cached";
import { Breadcrumbs } from "../../shared";

/**
 * Product detail. Everything in the JSON-LD (name, description, images,
 * price, availability, SKU, category, attributes) is also visible on the page.
 */
type Props = PageProps<"/site/[tenantId]/produk/[slug]">;

async function load(params: Props["params"]) {
  const { tenantId, slug } = await params;
  const [site, product, checkout] = await Promise.all([getSite(tenantId), getProduct(tenantId, slug), getCheckoutAvailability(tenantId)]);
  return { site, product, checkout };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site, product: p } = await load(params);
  if (!p) return { robots: { index: false } };
  const path = storefrontPaths.product(p.slug);
  const title = p.seoTitle || pageTitle(site.business.name, p.name);
  const description = metaDescription(p.seoDescription, p.summary, p.description, `${p.name} — ${priceLabel(p.priceMin, p.priceMax)}.`);
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { url: path, title, ...(description && { description }), ...(p.images.length && { images: p.images.map((i) => ({ url: i.url, width: i.width, height: i.height, alt: i.alt })) }) },
  };
}

export default function ProductPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Props["params"] }) {
  const { site, product: p, checkout } = await load(params);
  if (!p) notFound();
  const canOrder = checkout.whatsapp || checkout.online;
  const path = storefrontPaths.product(p.slug);
  const url = absoluteUrl(site.origin, path);
  const crumbs = [
    { name: "Beranda", path: storefrontPaths.home() },
    { name: "Produk", path: storefrontPaths.products() },
    ...(p.category ? [{ name: p.category.name, path: storefrontPaths.category(p.category.slug) }] : []),
    { name: p.name, path },
  ];
  const wa = whatsappUrl(site.business.whatsappNumber, `Halo ${site.business.name}, saya tertarik dengan ${p.name} (${url}).`);
  const single = p.variants.length === 1 ? p.variants[0] : null;
  const [cover, ...rest] = p.images;

  return (
    <Container className="space-y-8 py-8">
      <JsonLdScript json={serializeJsonLd([productJsonLd(p, url, site.origin), breadcrumbJsonLd(crumbs, site.origin)])} />
      <Breadcrumbs items={crumbs} />
      <div className="grid gap-8 md:grid-cols-2">
        <div className="space-y-3">
          {cover ? (
            <StoreImage src={cover.url} alt={cover.alt} width={cover.width} height={cover.height} priority className="w-full rounded-[var(--store-radius)] border bg-white object-contain" />
          ) : (
            <div className="flex aspect-square items-center justify-center rounded-[var(--store-radius)] bg-[var(--store-accent-soft)] text-neutral-500">Belum ada foto</div>
          )}
          {rest.length > 0 && (
            <ul className="grid grid-cols-4 gap-2">
              {rest.map((img) => (
                <li key={img.url}>
                  <StoreImage src={img.url} alt={img.alt} width={img.width} height={img.height} className="aspect-square w-full rounded-md border bg-white object-cover" />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold tracking-tight">{p.name}</h1>
            {p.summary && <p className="text-neutral-700">{p.summary}</p>}
          </div>
          <div className="space-y-1">
            <p className="text-2xl font-semibold text-[var(--store-accent)]">
              {priceLabel(p.priceMin, p.priceMax)}
              {single?.compareAtPrice !== undefined && single.compareAtPrice !== null && single.compareAtPrice > single.price && (
                <span className="ml-3 text-base font-normal text-neutral-500 line-through">{formatRupiah(single.compareAtPrice)}</span>
              )}
            </p>
            {p.availability && <p className={p.availability === "InStock" ? "text-sm text-emerald-700" : "text-sm text-neutral-500"}>{p.availability === "InStock" ? "Tersedia" : "Stok habis"}</p>}
            {single?.sku && <p className="text-xs text-neutral-500">{`SKU: ${single.sku}`}</p>}
          </div>

          {p.variants.length > 1 && (
            <table className="w-full text-sm">
              <caption className="mb-1 text-left text-neutral-500">Pilihan</caption>
              <tbody className="divide-y border-y">
                {p.variants.map((v) => (
                  <tr key={v.title}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      {v.title}
                      {v.sku && <span className="block text-xs text-neutral-500">{`SKU: ${v.sku}`}</span>}
                    </th>
                    <td className="py-2 pr-3 text-right font-medium">{formatRupiah(v.price)}</td>
                    {v.available !== null && <td className="py-2 text-right text-neutral-500">{v.available > 0 ? `Stok ${formatNumber(v.available)}` : "Habis"}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {canOrder && (
            <AddToCart product={{ name: p.name, slug: p.slug, image: cover?.url ?? null }} variants={p.variants.map((v) => ({ id: v.id, title: v.title, price: v.price, available: v.available }))} />
          )}
          {wa && (
            <StoreButton href={wa} target="_blank" rel="noopener" variant={canOrder ? "outline" : "solid"} className="w-full sm:w-auto">
              {canOrder ? "Tanya lewat WhatsApp" : "Tanya / pesan lewat WhatsApp"}
            </StoreButton>
          )}

          {p.attributes.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
              {p.attributes.map((a) => (
                <div key={a.name} className="contents">
                  <dt className="text-neutral-500">{a.name}</dt>
                  <dd>{a.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      {p.description && (
        <section className="max-w-3xl space-y-2">
          <h2 className="text-xl font-semibold">Deskripsi</h2>
          <p className="leading-relaxed whitespace-pre-line text-neutral-700">{p.description}</p>
        </section>
      )}
    </Container>
  );
}
