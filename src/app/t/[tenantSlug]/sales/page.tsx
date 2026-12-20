import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenant } from "@/server/http/page-auth";
import { getCommerceSettings, listShippingMethods, webhookUrl } from "@/server/modules/commerce/settings.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { CheckoutSettingsForm, PaymentCredentials, ShippingMethods } from "./sales-settings";

export const metadata: Metadata = { title: "Pengaturan penjualan" };

type Props = PageProps<"/t/[tenantSlug]/sales">;

export default function SalesSettingsPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <SalesSettings params={params} />
    </Suspense>
  );
}

async function SalesSettings({ params }: { params: Props["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "business.update")) return <NoAccess title="Pengaturan penjualan" />;
  const [data, methods] = await Promise.all([getCommerceSettings(ctx), listShippingMethods(ctx)]);
  const api = `/api/v1/tenants/${ctx.tenantId}`;

  return (
    <div className="space-y-10">
      <PageHeader title="Pengaturan penjualan" description="Cara pembeli memesan di website, ongkir, dan pembayaran online." />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Checkout</h2>
        {!data.defaultWarehouse && <p className="text-sm text-destructive">Belum ada gudang utama aktif; produk dengan stok terlacak tidak bisa dipesan.</p>}
        <CheckoutSettingsForm
          endpoint={`${api}/commerce-settings`}
          initial={data.settings}
          savedProviders={data.credentials.map((c) => c.provider)}
          hasWhatsappNumber={data.hasWhatsappNumber}
          profileHref={`/t/${ctx.tenantSlug}/profile`}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Cara pengiriman</h2>
        <ShippingMethods
          endpoint={`${api}/shipping-methods`}
          methods={methods.map((m) => ({ id: m.id, name: m.name, kind: m.kind, fee: m.fee, description: m.description, areas: m.areas, position: m.position, isActive: m.isActive }))}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Pembayaran online</h2>
        {can(ctx, "payments.manage") ? (
          <>
            <p className="text-sm text-muted-foreground">
              Kunci API disimpan terenkripsi dan tidak pernah ditampilkan lagi. Uji dulu dengan mode sandbox sebelum memakai mode produksi.
            </p>
            <PaymentCredentials
              endpoint={`${api}/payment-credentials`}
              credentials={data.credentials.map((c) => ({ provider: c.provider, mode: c.mode, hint: c.hint, updatedAt: c.updatedAt.toISOString() }))}
              webhookUrls={{ MIDTRANS: webhookUrl("MIDTRANS", ctx.tenantId), XENDIT: webhookUrl("XENDIT", ctx.tenantId) }}
            />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Hanya pemilik bisnis yang dapat mengatur kunci API pembayaran.</p>
        )}
      </section>
    </div>
  );
}
