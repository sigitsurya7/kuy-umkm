"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api-client";

export type OrderActionFlags = {
  setShippingFee: boolean;
  confirm: boolean;
  markPaid: boolean;
  ship: boolean;
  complete: boolean;
  cancel: boolean;
  markRefunded: boolean;
  clearAttention: boolean;
};

type Kind = "shipping-fee" | "confirm" | "mark-paid" | "ship" | "complete" | "cancel" | "refund" | "clear-attention";

const COPY: Record<Kind, { title: string; description: string; submit: string; done: string; destructive?: boolean }> = {
  "shipping-fee": { title: "Tetapkan ongkir", description: "Total pesanan diperbarui. Sampaikan total baru ke pembeli lewat WhatsApp.", submit: "Simpan ongkir", done: "Ongkir disimpan." },
  confirm: { title: "Konfirmasi pesanan?", description: "Stok yang ditahan untuk pesanan ini dikurangi dari gudang.", submit: "Konfirmasi", done: "Pesanan dikonfirmasi." },
  "mark-paid": { title: "Tandai sudah dibayar?", description: "Gunakan setelah Anda menerima transfer atau uang tunai dari pembeli.", submit: "Tandai lunas", done: "Pembayaran dicatat." },
  ship: { title: "Kirim pesanan", description: "Nomor resi ditampilkan di halaman status pesanan pembeli.", submit: "Tandai dikirim", done: "Pesanan ditandai dikirim." },
  complete: { title: "Tandai selesai?", description: "Gunakan saat barang sudah diterima atau diambil pembeli.", submit: "Tandai selesai", done: "Pesanan selesai." },
  cancel: { title: "Batalkan pesanan?", description: "Pembatalan tidak bisa diurungkan. Pembeli melihat alasan pembatalan.", submit: "Batalkan pesanan", done: "Pesanan dibatalkan.", destructive: true },
  refund: { title: "Tandai dana sudah dikembalikan?", description: "Platform tidak mengembalikan dana otomatis. Lakukan pengembalian di dasbor penyedia pembayaran atau lewat transfer, lalu catat di sini.", submit: "Dana sudah dikembalikan", done: "Pengembalian dana dicatat." },
  "clear-attention": { title: "Hapus tanda perhatian", description: "Tulis apa yang sudah Anda lakukan; catatan ini tersimpan di riwayat pesanan.", submit: "Hapus tanda", done: "Tanda perhatian dihapus." },
};

export function OrderActions({ endpoint, actions, status }: { endpoint: string; actions: OrderActionFlags; status: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fee, setFee] = useState("");
  const [courier, setCourier] = useState("");
  const [tracking, setTracking] = useState("");
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const [note, setNote] = useState("");

  function show(kind: Kind) {
    setError(null);
    setOpen(kind);
  }

  function body(kind: Kind): unknown {
    switch (kind) {
      case "shipping-fee":
        return { fee: Number(fee.replace(/\D/g, "")) };
      case "ship":
        return { courier, trackingNumber: tracking };
      case "cancel":
        return { reason, restock };
      case "clear-attention":
        return { note };
      default:
        return undefined;
    }
  }

  async function run(kind: Kind) {
    if (kind === "shipping-fee" && !/\d/.test(fee)) {
      setError("Isi ongkir dalam rupiah.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(`${endpoint}/${kind}`, { method: "POST", body: body(kind) });
      toast.success(COPY[kind].done);
      setOpen(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  }

  const buttons: { kind: Kind; label: string; enabled: boolean; variant?: "default" | "outline" | "ghost" }[] = [
    { kind: "shipping-fee", label: "Tetapkan ongkir", enabled: actions.setShippingFee, variant: "outline" },
    { kind: "confirm", label: "Konfirmasi pesanan", enabled: actions.confirm },
    { kind: "ship", label: "Kirim", enabled: actions.ship },
    { kind: "complete", label: "Tandai selesai", enabled: actions.complete, variant: actions.ship ? "outline" : "default" },
    { kind: "mark-paid", label: "Tandai lunas", enabled: actions.markPaid, variant: "outline" },
    { kind: "refund", label: "Dana dikembalikan", enabled: actions.markRefunded, variant: "outline" },
    { kind: "clear-attention", label: "Hapus tanda perhatian", enabled: actions.clearAttention, variant: "outline" },
    { kind: "cancel", label: "Batalkan", enabled: actions.cancel, variant: "ghost" },
  ];
  const copy = open ? COPY[open] : null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {buttons
          .filter((b) => b.enabled)
          .map((b) => (
            <Button key={b.kind} variant={b.variant ?? "default"} className={b.kind === "cancel" ? "text-destructive" : undefined} onClick={() => show(b.kind)}>
              {b.label}
            </Button>
          ))}
      </div>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          {open && copy && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(open);
              }}
            >
              <DialogHeader>
                <DialogTitle>{copy.title}</DialogTitle>
                <DialogDescription>{copy.description}</DialogDescription>
              </DialogHeader>
              {open === "shipping-fee" && (
                <div className="space-y-2">
                  <Label htmlFor="fee">Ongkir (Rp)</Label>
                  <Input id="fee" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="15000" autoFocus />
                </div>
              )}
              {open === "ship" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="courier">Kurir</Label>
                    <Input id="courier" value={courier} onChange={(e) => setCourier(e.target.value)} placeholder="JNE, J&T, kurir toko…" autoFocus />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="tracking">Nomor resi (opsional)</Label>
                    <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} />
                  </div>
                </>
              )}
              {open === "cancel" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="reason">Alasan</Label>
                    <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                  </div>
                  {status !== "PENDING" && (
                    <Label className="flex items-center gap-2 font-normal">
                      <Checkbox checked={restock} onCheckedChange={(v) => setRestock(v === true)} />
                      Kembalikan barang ke stok
                    </Label>
                  )}
                </>
              )}
              {open === "clear-attention" && (
                <div className="space-y-2">
                  <Label htmlFor="note">Catatan</Label>
                  <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
                </div>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(null)}>
                  Kembali
                </Button>
                <Button type="submit" variant={copy.destructive ? "destructive" : "default"} disabled={busy}>
                  {busy ? "Memproses…" : copy.submit}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
