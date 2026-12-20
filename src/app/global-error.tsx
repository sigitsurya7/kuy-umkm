"use client";

/** Replaces the root layout when it fails; must render its own document and cannot rely on global CSS. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;
  return (
    <html lang="id">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>
        <title>Terjadi kesalahan</title>
        <main role="alert" style={{ maxWidth: 420, margin: "64px auto", padding: "0 16px", textAlign: "center" }}>
          <h1 style={{ fontSize: 18 }}>Terjadi kesalahan</h1>
          <p style={{ fontSize: 14, color: "#555" }}>Halaman gagal dimuat. Coba lagi beberapa saat lagi.</p>
          {digest && <p style={{ fontSize: 12, color: "#777", fontFamily: "monospace" }}>Kode: {digest}</p>}
          <button type="button" onClick={() => retry()} style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #ccc", background: "#fff" }}>
            Coba lagi
          </button>
        </main>
      </body>
    </html>
  );
}
