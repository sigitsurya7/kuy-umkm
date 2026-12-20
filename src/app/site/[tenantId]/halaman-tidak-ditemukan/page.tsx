import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/storefront/parts";

/**
 * Rendered by the proxy's 404 rewrite (status 404 set there). Reached
 * directly, the path itself is reserved and also answers 404.
 */
export const metadata: Metadata = {
  title: { absolute: "Halaman tidak ditemukan" },
  robots: { index: false, follow: true },
};

export default function StorefrontNotFound() {
  return (
    <Container className="max-w-xl space-y-4 py-20 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Halaman tidak ditemukan</h1>
      <p className="text-neutral-600">Alamat yang Anda buka tidak ada atau sudah dipindahkan.</p>
      <p className="flex justify-center gap-4 text-sm">
        <Link href="/" className="font-medium text-[var(--store-accent)] hover:underline">
          Ke beranda
        </Link>
        <Link href="/produk" className="font-medium text-[var(--store-accent)] hover:underline">
          Lihat produk
        </Link>
      </p>
    </Container>
  );
}
