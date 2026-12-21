import type { Metadata } from "next";
import { Lora } from "next/font/google";
import { headers } from "next/headers";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Suspense } from "react";
import { CartLink } from "@/components/storefront/cart/cart-link";
import { Container, JsonLdScript, StoreImage } from "@/components/storefront/parts";
import { PLATFORM_NAME } from "@/lib/brand";
import { businessJsonLd, metaDescription, serializeJsonLd, websiteJsonLd } from "@/server/modules/seo/seo";
import { NOT_FOUND_HEADER } from "@/server/modules/storefront/router";
import type { SiteVM } from "@/server/modules/storefront/storefront.service";
import { PALETTES, type Theme } from "@/server/modules/website/templates";
import { getCheckoutAvailability, getSite } from "../cached";

const serif = Lora({ variable: "--font-store-serif", subsets: ["latin"], display: "swap" });

type Props = LayoutProps<"/site/[tenantId]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite((await params).tenantId);
  const b = site.business;
  // Pages rendered for a 404 (see NOT_FOUND_HEADER) get only this metadata:
  // Next.js does not merge the not-found page's own metadata into that response.
  if ((await headers()).get(NOT_FOUND_HEADER) === "1") {
    return { metadataBase: new URL(site.origin), title: { absolute: `Halaman tidak ditemukan · ${b.name}` }, robots: { index: false, follow: true } };
  }
  return {
    metadataBase: new URL(site.origin),
    title: { absolute: b.name },
    description: metaDescription(b.tagline, b.description),
    // A site that was never published must not be indexed (holding page only).
    robots: site.published ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { siteName: b.name, locale: "id_ID", type: "website" },
    ...(b.logoUrl && { icons: { icon: b.logoUrl } }),
  };
}

export default function SiteLayout({ children, params }: Props) {
  return (
    <Suspense fallback={null}>
      <Frame params={params}>{children}</Frame>
    </Suspense>
  );
}

const DEFAULT_THEME: Theme = { palette: "hijau", font: "sans" };

async function Frame({ params, children }: { params: Props["params"]; children: React.ReactNode }) {
  const tenantId = (await params).tenantId;
  const [site, checkout] = await Promise.all([getSite(tenantId), getCheckoutAvailability(tenantId)]);
  const theme = site.published?.content.theme ?? DEFAULT_THEME;
  const template = site.published?.release.key ?? "sederhana";
  const palette = PALETTES[theme.palette];
  const style: CSSProperties & Record<`--${string}`, string> = {
    "--store-accent": palette.accent,
    "--store-accent-soft": palette.accentSoft,
    "--store-radius": template === "hangat" ? "1rem" : "0.5rem",
    "--store-heading-font": theme.font === "serif" ? "var(--font-store-serif), Georgia, serif" : "var(--font-geist), system-ui, sans-serif",
    fontFamily: theme.font === "serif" ? "var(--font-store-serif), Georgia, serif" : "var(--font-geist), system-ui, sans-serif",
  };

  return (
    <div className={`${serif.variable} flex min-h-dvh flex-col bg-neutral-50 text-neutral-900`} style={style} data-template={template}>
      <JsonLdScript json={serializeJsonLd([businessJsonLd(site.business, site.origin), websiteJsonLd(site.business, site.origin)])} />
      <Header site={site} showCart={!!site.published && (checkout.whatsapp || checkout.online)} />
      <main className="flex-1">{children}</main>
      <Footer site={site} />
    </div>
  );
}

function Header({ site, showCart }: { site: SiteVM; showCart: boolean }) {
  const b = site.business;
  return (
    <header className="border-b bg-white">
      <Container className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
        <Link href="/" className="flex items-center gap-3 font-semibold">
          {b.logoUrl && <StoreImage src={b.logoUrl} alt="" width={36} height={36} className="size-9 rounded-md object-cover" priority />}
          <span className="text-lg">{b.name}</span>
        </Link>
        {site.published && (
          <nav aria-label="Navigasi utama">
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {site.nav.map((item) => (
                <li key={item.path}>
                  <Link href={item.path} className="text-neutral-700 hover:text-[var(--store-accent)]">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {showCart && <CartLink />}
      </Container>
    </header>
  );
}

function Footer({ site }: { site: SiteVM }) {
  const b = site.business;
  const place = [b.address.line, b.address.city, b.address.province].filter(Boolean).join(", ");
  return (
    <footer className="mt-12 border-t bg-white py-8 text-sm text-neutral-600">
      <Container className="flex flex-col gap-4 sm:flex-row sm:justify-between">
        <div className="space-y-1">
          <p className="font-medium text-neutral-900">{b.name}</p>
          {place && <p>{place}</p>}
        </div>
        {site.social.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {site.social.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener me" className="hover:text-[var(--store-accent)]">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Container>
      <Container className="mt-6 text-xs text-neutral-400">Dibuat dengan {PLATFORM_NAME}</Container>
    </footer>
  );
}
