"use client";

import { Button } from "@/components/ui/button";

/**
 * Shared fallback for error boundaries. Production server errors arrive
 * without their message (Next.js strips it); the digest is a reference that
 * matches the server log line written by src/instrumentation.ts.
 */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;
  return (
    <div role="alert" className="mx-auto max-w-md space-y-3 px-4 py-16 text-center">
      <h1 className="text-lg font-semibold">Terjadi kesalahan</h1>
      <p className="text-sm text-muted-foreground">Halaman ini gagal dimuat. Coba lagi; jika masih gagal, sampaikan kode di bawah kepada dukungan.</p>
      {digest && <p className="font-mono text-xs text-muted-foreground">Kode: {digest}</p>}
      <Button onClick={() => retry()}>Coba lagi</Button>
    </div>
  );
}
