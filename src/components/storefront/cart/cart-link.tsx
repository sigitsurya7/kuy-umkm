"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useCartCount, useHydrated } from "./cart-store";

export function CartLink() {
  const hydrated = useHydrated();
  const count = useCartCount();
  const shown = hydrated && count > 0;
  return (
    <Link
      href="/keranjang"
      className="relative inline-flex size-10 items-center justify-center rounded-full text-neutral-700 hover:bg-[var(--store-accent-soft)] hover:text-[var(--store-accent)]"
      aria-label={shown ? `Keranjang, ${count} barang` : "Keranjang"}
    >
      <ShoppingBag className="size-5" aria-hidden />
      {shown && (
        <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-[var(--store-accent)] px-1 text-center text-[11px] leading-5 font-semibold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
