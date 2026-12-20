import type { Metadata } from "next";
import { Suspense } from "react";
import { Container, StoreButton, whatsappUrl } from "@/components/storefront/parts";
import { ContactDetails, hasContactDetails } from "@/components/storefront/sections";
import { storefrontPaths } from "@/lib/storefront-paths";
import { metaDescription, pageTitle } from "@/server/modules/seo/seo";
import { getSite } from "../../cached";

type Props = PageProps<"/site/[tenantId]/kontak">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite((await params).tenantId);
  const b = site.business;
  const place = [b.address.line, b.address.city].filter(Boolean).join(", ");
  return {
    title: { absolute: pageTitle(b.name, "Kontak") },
    description: metaDescription(place ? `Alamat dan kontak ${b.name}: ${place}.` : `Kontak ${b.name}.`),
    alternates: { canonical: storefrontPaths.contact() },
  };
}

export default function ContactPage({ params }: Props) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Props["params"] }) {
  const site = await getSite((await params).tenantId);
  const b = site.business;
  const wa = whatsappUrl(b.whatsappNumber, `Halo ${b.name}, saya ingin bertanya.`);
  const map = b.geo ? `https://www.google.com/maps/search/?api=1&query=${b.geo.latitude},${b.geo.longitude}` : null;
  return (
    <Container className="max-w-4xl space-y-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Kontak</h1>
      {hasContactDetails(site, true) ? (
        <div className="rounded-[var(--store-radius)] border bg-white p-5">
          <ContactDetails site={site} showHours />
        </div>
      ) : (
        <p className="text-neutral-600">{b.name} belum mencantumkan detail kontak.</p>
      )}
      <div className="flex flex-wrap gap-3">
        {wa && (
          <StoreButton href={wa} target="_blank" rel="noopener">
            Chat lewat WhatsApp
          </StoreButton>
        )}
        {map && (
          <StoreButton href={map} target="_blank" rel="noopener" variant="outline">
            Buka di peta
          </StoreButton>
        )}
      </div>
    </Container>
  );
}
