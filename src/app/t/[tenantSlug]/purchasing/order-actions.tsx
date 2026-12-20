"use client";

import { PackageCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api-client";

/** Status transitions: DRAFT → ORDERED, DRAFT/ORDERED → CANCELLED. */
export function OrderStatusActions({ endpoint, canOrder, canCancel }: { endpoint: string; canOrder: boolean; canCancel: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<null | "ORDERED" | "CANCELLED">(null);
  const [busy, setBusy] = useState(false);

  async function run(status: "ORDERED" | "CANCELLED") {
    setBusy(true);
    try {
      await api(`${endpoint}/status`, { method: "POST", body: { status } });
      toast.success(status === "ORDERED" ? "Pesanan ditandai sudah dipesan." : "Pesanan dibatalkan.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <>
      {canCancel && (
        <Button variant="ghost" className="text-destructive" onClick={() => setConfirm("CANCELLED")}>
          Batalkan pesanan
        </Button>
      )}
      {canOrder && <Button onClick={() => setConfirm("ORDERED")}>Tandai sudah dipesan</Button>}
      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "ORDERED" ? "Tandai sudah dipesan?" : "Batalkan pesanan pembelian?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "ORDERED"
                ? "Setelah dipesan, isi pesanan tidak bisa diubah lagi dan barang dapat mulai diterima."
                : "Pesanan yang dibatalkan tidak bisa diaktifkan kembali. Stok tidak berubah."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Kembali</AlertDialogCancel>
            <AlertDialogAction variant={confirm === "CANCELLED" ? "destructive" : "default"} disabled={busy} onClick={() => confirm && run(confirm)}>
              {busy ? "Memproses…" : "Ya, lanjutkan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type ReceiveLine = { id: string; item: string; remaining: number };

/** Records goods received; each line accepts at most what is still outstanding. */
export function ReceiveGoods({ endpoint, lines }: { endpoint: string; lines: ReceiveLine[] }) {
  const router = useRouter();
  const form = useForm<{ qty: string[] }>({ defaultValues: { qty: lines.map((l) => String(l.remaining)) } });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ qty }) => {
    const entries: { lineId: string; quantity: number }[] = [];
    let invalid = false;
    lines.forEach((l, i) => {
      const t = qty[i].trim();
      if (t === "" || t === "0") return;
      if (!/^\d+$/.test(t) || Number(t) > l.remaining) {
        form.setError(`qty.${i}`, { message: `0–${l.remaining}` });
        invalid = true;
        return;
      }
      entries.push({ lineId: l.id, quantity: Number(t) });
    });
    if (invalid) return;
    if (entries.length === 0) {
      toast.error("Isi jumlah barang yang diterima.");
      return;
    }
    try {
      await api(`${endpoint}/receive`, { method: "POST", body: { lines: entries } });
      toast.success("Penerimaan barang dicatat dan stok bertambah.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Terjadi kesalahan.");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-xl border p-4 md:rounded-lg">
      <h2 className="text-sm font-semibold">Terima barang</h2>
      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>Produk</TableHead>
            <TableHead className="text-right">Belum diterima</TableHead>
            <TableHead className="w-32 text-right">Diterima sekarang</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l, i) => (
            <TableRow key={l.id}>
              <TableCell card="title">{l.item}</TableCell>
              <TableCell label="Belum diterima" className="text-right tabular-nums">{l.remaining}</TableCell>
              <TableCell label="Diterima sekarang" className="text-right max-md:items-center">
                <Input
                  inputMode="numeric"
                  className="ml-auto w-24 text-right"
                  aria-label={`Jumlah diterima ${l.item}`}
                  aria-invalid={!!errors.qty?.[i]}
                  {...form.register(`qty.${i}`)}
                />
                {errors.qty?.[i] && <span className="text-xs text-destructive">{errors.qty[i]?.message}</span>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting}>
          <PackageCheck />
          {isSubmitting ? "Mencatat…" : "Catat penerimaan"}
        </Button>
      </div>
    </form>
  );
}
