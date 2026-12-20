import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckoutView } from "@/components/storefront/cart/checkout-view";
import { Container } from "@/components/storefront/parts";
import { pageTitle } from "@/server/modules/seo/seo";
import { getSite } from "../../cached";

type Props = PageProps<"/site/[tenantId]/keranjang">;

/** Cart + checkout. Private to the buyer's browser: never indexed. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite((await params).tenantId);
  return { title: { absolute: pageTitle(site.business.name, "Keranjang") }, robots: { index: false, follow: false } };
}

export default function CartPage({ params }: Props) {
  return (
    <Container className="space-y-6 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Keranjang</h1>
      <Suspense fallback={<p className="text-neutral-500">Memuat keranjang…</p>}>
        <Content params={params} />
      </Suspense>
    </Container>
  );
}

async function Content({ params }: { params: Props["params"] }) {
  const site = await getSite((await params).tenantId);
  return <CheckoutView businessName={site.business.name} />;
}
