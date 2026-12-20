import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RetryPayment } from "@/components/storefront/cart/retry-payment";
import { Container, StoreButton, whatsappUrl } from "@/components/storefront/parts";
import { formatDateTime, formatRupiah } from "@/lib/format";
import { getOrderByToken, type PublicOrderView } from "@/server/modules/commerce/checkout.service";
import { ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/server/modules/commerce/labels";
import { pageTitle } from "@/server/modules/seo/seo";
import { getSite } from "../../../cached";

type Props = PageProps<"/site/[tenantId]/pesanan/[token]">;

/**
 * Buyer's order status. The URL token is the only credential, so the page is
 * never indexed, never cached, and sends no referrer to linked sites.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite((await params).tenantId);
  return {
    title: { absolute: pageTitle(site.business.name, "Status pesanan") },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default function OrderStatusPage({ params }: Props) {
  return (
    <Container className="max-w-3xl space-y-6 py-8">
      <Suspense fallback={<p className="text-neutral-500">Memuat pesanan…</p>}>
        <Content params={params} />
      </Suspense>
    </Container>
  );
}

async function Content({ params }: { params: Props["params"] }) {
  await connection(); // live order state, per request
  const { tenantId, token } = await params;
  const [site, order] = await Promise.all([getSite(tenantId), getOrderByToken(tenantId, token)]);
  if (!order) notFound();
  const wa = whatsappUrl(site.business.whatsappNumber, `Halo ${site.business.name}, saya ingin menanyakan pesanan ${order.number}.`);

  return (
    <>
      <header className="space-y-2">
        <p className="text-sm text-neutral-500">Pesanan {order.number}</p>
        <h1 className="text-3xl font-semibold tracking-tight">{headline(order)}</h1>
        <p className="text-sm text-neutral-600">
          Dibuat {formatDateTime(order.placedAt)} · Pembayaran: {PAYMENT_STATUS_LABEL[order.paymentStatus]}
        </p>
      </header>

      {order.status === "PENDING" && order.expiresAt && (
        <div className="space-y-3 rounded-[var(--store-radius)] border bg-white p-4">
          {order.channel === "ONLINE" ? (
            <>
              <p>Selesaikan pembayaran sebelum {formatDateTime(order.expiresAt)}. Setelah itu pesanan dibatalkan otomatis.</p>
              {order.paymentUrl && <StoreButton href={order.paymentUrl}>Lanjutkan pembayaran</StoreButton>}
              {order.canRetryPayment && <RetryPayment token={token} />}
              {!order.paymentUrl && !order.canRetryPayment && <p className="text-sm text-neutral-600">Pembayaran sedang diproses. Muat ulang halaman ini beberapa saat lagi.</p>}
            </>
          ) : (
            <p>
              Penjual akan mengonfirmasi pesanan lewat WhatsApp. Bila belum dikonfirmasi sampai {formatDateTime(order.expiresAt)}, pesanan dibatalkan
              otomatis.
            </p>
          )}
        </div>
      )}

      {order.trackingNumber && (
        <p className="rounded-[var(--store-radius)] border bg-white p-4">
          Dikirim dengan {order.courier}, nomor resi <strong>{order.trackingNumber}</strong>.
        </p>
      )}

      <section aria-labelledby="items-heading" className="space-y-2">
        <h2 id="items-heading" className="text-lg font-semibold">
          Rincian
        </h2>
        <table className="w-full rounded-[var(--store-radius)] border bg-white text-sm">
          <tbody className="divide-y">
            {order.items.map((i, n) => (
              <tr key={n}>
                <td className="p-3">
                  {i.name}
                  {i.variantTitle && <span className="block text-neutral-500">{i.variantTitle}</span>}
                </td>
                <td className="p-3 text-right whitespace-nowrap">
                  {i.quantity} × {formatRupiah(i.unitPrice)}
                </td>
                <td className="p-3 text-right font-medium whitespace-nowrap">{formatRupiah(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t">
            <tr>
              <td colSpan={2} className="p-3 text-right">
                Subtotal
              </td>
              <td className="p-3 text-right">{formatRupiah(order.subtotal)}</td>
            </tr>
            {order.shippingMethodName && (
              <tr>
                <td colSpan={2} className="p-3 text-right">
                  {order.shippingMethodName}
                </td>
                <td className="p-3 text-right">
                  {order.shippingKind === "DELIVERY" && order.shippingFee === null ? "menunggu penjual" : formatRupiah(order.shippingFee ?? 0)}
                </td>
              </tr>
            )}
            <tr className="font-semibold">
              <td colSpan={2} className="p-3 text-right">
                Total
              </td>
              <td className="p-3 text-right">{formatRupiah(order.total)}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      {order.timeline.length > 0 && (
        <section aria-labelledby="timeline-heading" className="space-y-2">
          <h2 id="timeline-heading" className="text-lg font-semibold">
            Riwayat
          </h2>
          <ol className="space-y-2 border-l pl-4 text-sm">
            {order.timeline.map((e, n) => (
              <li key={n}>
                <time className="block text-neutral-500" dateTime={e.at.toISOString()}>
                  {formatDateTime(e.at)}
                </time>
                {e.message}
              </li>
            ))}
          </ol>
        </section>
      )}

      {wa && (
        <StoreButton href={wa} target="_blank" rel="noopener noreferrer" variant="outline">
          Hubungi penjual
        </StoreButton>
      )}
    </>
  );
}

function headline(o: PublicOrderView) {
  if (o.status === "PENDING") return o.channel === "ONLINE" ? "Menunggu pembayaran" : "Menunggu konfirmasi penjual";
  return `Pesanan ${ORDER_STATUS_LABEL[o.status].toLowerCase()}`;
}
