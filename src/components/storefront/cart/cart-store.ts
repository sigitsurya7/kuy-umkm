"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { MAX_CART_LINES, MAX_LINE_QUANTITY } from "@/server/modules/commerce/schemas";

/**
 * The buyer's cart, kept in localStorage. localStorage is per origin, and each
 * store has its own host, so carts never mix between tenants.
 *
 * Names, prices and images here are only a display snapshot; the server
 * re-prices every line (POST /api/toko/keranjang) and at checkout.
 */
const cartLine = z.object({
  variantId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  name: z.string().max(300),
  variantTitle: z.string().max(300),
  slug: z.string().max(200),
  price: z.number().int().min(0),
  image: z.string().max(500).nullable(),
});

export type CartLine = z.infer<typeof cartLine>;

type CartState = {
  lines: CartLine[];
  add: (line: CartLine) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  /** Replaces display snapshots with server data; drops lines the server no longer sells. */
  sync: (fresh: Omit<CartLine, "quantity">[], unavailable: string[]) => void;
  clear: () => void;
};

const clampQty = (n: number) => Math.max(1, Math.min(MAX_LINE_QUANTITY, Math.floor(n)));

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (line) =>
        set((s) => {
          const existing = s.lines.find((l) => l.variantId === line.variantId);
          if (existing) {
            return { lines: s.lines.map((l) => (l.variantId === line.variantId ? { ...line, quantity: clampQty(l.quantity + line.quantity) } : l)) };
          }
          if (s.lines.length >= MAX_CART_LINES) return s;
          return { lines: [...s.lines, { ...line, quantity: clampQty(line.quantity) }] };
        }),
      setQuantity: (variantId, quantity) => set((s) => ({ lines: s.lines.map((l) => (l.variantId === variantId ? { ...l, quantity: clampQty(quantity) } : l)) })),
      remove: (variantId) => set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) })),
      sync: (fresh, unavailable) =>
        set((s) => {
          const byId = new Map(fresh.map((f) => [f.variantId, f]));
          const gone = new Set(unavailable);
          return {
            lines: s.lines.filter((l) => !gone.has(l.variantId)).map((l) => {
              const f = byId.get(l.variantId);
              return f ? { ...f, quantity: l.quantity } : l;
            }),
          };
        }),
      clear: () => set({ lines: [] }),
    }),
    {
      name: "keranjang",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ lines: s.lines }),
      // Stored data is untrusted (edited by hand, older format): keep only valid lines.
      merge: (persisted, current) => {
        const parsed = z.object({ lines: z.array(z.unknown()) }).safeParse(persisted);
        const lines = parsed.success ? parsed.data.lines.flatMap((l) => { const r = cartLine.safeParse(l); return r.success ? [r.data] : []; }) : [];
        return { ...current, lines: lines.slice(0, MAX_CART_LINES) };
      },
    },
  ),
);

const noopSubscribe = () => () => {};

/**
 * false during server render and hydration, true afterwards. The cart lives
 * only in the browser, so cart UI renders after hydration to avoid mismatches.
 */
export function useHydrated() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export function useCartCount() {
  return useCart((s) => s.lines.reduce((n, l) => n + l.quantity, 0));
}
