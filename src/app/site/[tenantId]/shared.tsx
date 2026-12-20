import type { Metadata } from "next";
import Link from "next/link";
import { Sections } from "@/components/storefront/sections";
import { Container, JsonLdScript } from "@/components/storefront/parts";
import { faqJsonLd, metaDescription, pageTitle, serializeJsonLd } from "@/server/modules/seo/seo";
import type { SiteVM } from "@/server/modules/storefront/storefront.service";
import type { WebsitePage } from "@/server/modules/website/templates";
import { getSectionData } from "../cached";

/** Metadata for a website-builder page (home or custom). */
export function websitePageMetadata(site: SiteVM, page: WebsitePage, path: string): Metadata {
  const b = site.business;
  const title = page.seoTitle || (page.kind === "home" ? (b.tagline ? `${b.name} · ${b.tagline}` : b.name) : pageTitle(b.name, page.title));
  const description = metaDescription(page.seoDescription, ...(page.kind === "home" ? [b.tagline, b.description] : []), firstText(page));
  const image = b.coverUrl ?? b.logoUrl;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { url: path, title, ...(description && { description }), ...(image && { images: [image] }) },
  };
}

/** First paragraph-like text on the page, used when no SEO description was written. */
function firstText(page: WebsitePage): string | null {
  for (const s of page.sections) {
    if (s.type === "hero" && s.subheading) return s.subheading;
    if (s.type === "imageText") return s.text;
    if (s.type === "text") for (const b of s.blocks) if (b.type === "paragraph") return b.text;
  }
  return null;
}

export async function WebsitePageView({ site, page }: { site: SiteVM; page: WebsitePage }) {
  if (!site.published) return null;
  const data = await getSectionData(site.tenantId, page.sections);
  // FAQ structured data only for FAQ items rendered on this page.
  const faq = faqJsonLd(page.sections.flatMap((s) => (s.type === "faq" ? s.items : [])));
  return (
    <>
      {faq && <JsonLdScript json={serializeJsonLd([faq])} />}
      {page.kind === "custom" && !startsWithHeading(page) && (
        <Container className="pt-10">
          <h1 className="text-3xl font-semibold tracking-tight">{page.title}</h1>
        </Container>
      )}
      <Sections sections={page.sections} site={site} data={data} template={site.published.release.key} />
    </>
  );
}

/** Sections whose first heading becomes the page <h1>. */
const startsWithHeading = (page: WebsitePage) => {
  const first = page.sections[0];
  return !!first && (first.type !== "text" || !!first.heading);
};

/** ?halaman=N → N (≥1); anything else → null (invalid). Missing → 1. */
export function parsePageParam(value: string | string[] | undefined): number | null {
  if (value === undefined) return 1;
  if (typeof value !== "string" || !/^[1-9]\d{0,4}$/.test(value)) return null;
  return Number(value);
}

export function pagedPath(path: string, page: number) {
  return page > 1 ? `${path}?halaman=${page}` : path;
}

export function Pager({ path, page, pageCount }: { path: string; page: number; pageCount: number }) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Halaman" className="mt-8 flex items-center justify-center gap-4 text-sm">
      {page > 1 ? (
        <Link rel="prev" href={pagedPath(path, page - 1)} className="text-[var(--store-accent)] hover:underline">
          ‹ Sebelumnya
        </Link>
      ) : (
        <span className="text-neutral-400">‹ Sebelumnya</span>
      )}
      <span className="text-neutral-600">
        Halaman {page} dari {pageCount}
      </span>
      {page < pageCount ? (
        <Link rel="next" href={pagedPath(path, page + 1)} className="text-[var(--store-accent)] hover:underline">
          Berikutnya ›
        </Link>
      ) : (
        <span className="text-neutral-400">Berikutnya ›</span>
      )}
    </nav>
  );
}

export function Breadcrumbs({ items }: { items: { name: string; path: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-neutral-500">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, i) => (
          <li key={item.path} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden>/</span>}
            {i === items.length - 1 ? (
              <span aria-current="page" className="text-neutral-800">
                {item.name}
              </span>
            ) : (
              <Link href={item.path} className="hover:text-[var(--store-accent)]">
                {item.name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
