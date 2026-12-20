"use client";

import { useState } from "react";
import { z } from "zod";
import { ApiError } from "@/lib/api-client";
import { storeApi } from "./store-api";

export function RetryPayment({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const { paymentUrl } = await storeApi(`pesanan/${token}/bayar`, {}, z.object({ paymentUrl: z.string() }));
      window.location.assign(paymentUrl);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Gagal membuat pembayaran.");
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={pay}
        disabled={busy}
        className="inline-flex h-11 items-center justify-center rounded-[var(--store-radius)] bg-[var(--store-accent)] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
      >
        {busy ? "Memproses…" : "Bayar sekarang"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
