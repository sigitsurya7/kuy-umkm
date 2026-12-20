"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { formatRupiah } from "@/lib/format";
import { MAX_LINE_QUANTITY } from "@/server/modules/commerce/schemas";
import { useCart, useHydrated } from "./cart-store";

type Variant = { id: string; title: string; price: number; available: number | null };

/** Variant + quantity picker. Stock shown here can be minutes old; checkout re-checks it. */
export function AddToCart({ product, variants }: { product: { name: string; slug: string; image: string | null }; variants: Variant[] }) {
  const hydrated = useHydrated();
  const add = useCart((s) => s.add);
  const inCart = useCart((s) => s.lines.reduce((n, l) => n + (variants.some((v) => v.id === l.variantId) ? l.quantity : 0), 0));
  const firstBuyable = variants.find((v) => v.available === null || v.available > 0) ?? variants[0];
  const [variantId, setVariantId] = useState(firstBuyable.id);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const qtyId = useId();

  const variant = variants.find((v) => v.id === variantId) ?? firstBuyable;
  const max = variant.available === null ? MAX_LINE_QUANTITY : Math.min(MAX_LINE_QUANTITY, variant.available);
  const soldOut = max < 1;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (soldOut) return;
    add({ variantId: variant.id, quantity: Math.min(quantity, max), name: product.name, variantTitle: variant.title, slug: product.slug, price: variant.price, image: product.image });
    setAdded(true);
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-[var(--store-radius)] border bg-white p-4">
      {variants.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Pilih varian</legend>
          <div className="flex flex-wrap gap-2">
            {variants.map((v) => {
              const out = v.available !== null && v.available < 1;
              return (
                <label
                  key={v.id}
                  className={`cursor-pointer rounded-[var(--store-radius)] border px-3 py-2 text-sm has-checked:border-[var(--store-accent)] has-checked:bg-[var(--store-accent-soft)] has-disabled:cursor-not-allowed has-disabled:opacity-50`}
                >
                  <input
                    type="radio"
                    name="variant"
                    value={v.id}
                    checked={v.id === variantId}
                    disabled={out}
                    onChange={() => {
                      setVariantId(v.id);
                      setQuantity(1);
                      setAdded(false);
                    }}
                    className="sr-only"
                  />
                  {v.title} · {formatRupiah(v.price)}
                  {out && " (habis)"}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label htmlFor={qtyId} className="block text-sm font-medium">
            Jumlah
          </label>
          <input
            id={qtyId}
            type="number"
            inputMode="numeric"
            min={1}
            max={Math.max(1, max)}
            value={quantity}
            disabled={soldOut}
            onChange={(e) => {
              setQuantity(Math.max(1, Math.min(Math.max(1, max), Number(e.target.value) || 1)));
              setAdded(false);
            }}
            className="h-11 w-24 rounded-[var(--store-radius)] border px-3"
          />
        </div>
        <button
          type="submit"
          disabled={!hydrated || soldOut}
          className="inline-flex h-11 flex-1 items-center justify-center rounded-[var(--store-radius)] bg-[var(--store-accent)] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 sm:flex-none"
        >
          {soldOut ? "Stok habis" : "Tambah ke keranjang"}
        </button>
      </div>
      <p role="status" className="text-sm text-neutral-600">
        {added && hydrated ? (
          <>
            Ditambahkan ke keranjang ({inCart} barang dari produk ini).{" "}
            <Link href="/keranjang" className="font-medium text-[var(--store-accent)] underline">
              Lihat keranjang
            </Link>
          </>
        ) : null}
      </p>
    </form>
  );
}
