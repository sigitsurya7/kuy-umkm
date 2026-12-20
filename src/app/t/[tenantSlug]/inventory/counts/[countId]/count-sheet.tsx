"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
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
import { StickyActions } from "@/components/app/sticky-actions";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Line = {
  variantId: string;
  item: string;
  sku: string | null;
  expectedOnHand: number;
  countedQuantity: number | null;
  postedDelta: number | null;
};

type Values = { counted: string[] };

const parse = (v: string): number | null | "invalid" => {
  const t = v.trim();
  if (t === "") return null;
  return /^\d+$/.test(t) ? Number(t) : "invalid";
};

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");

export function CountSheet({ tenantId, countId, lines, editable }: { tenantId: string; countId: string; lines: Line[]; editable: boolean }) {
  const router = useRouter();
  const form = useForm<Values>({ defaultValues: { counted: lines.map((l) => (l.countedQuantity === null ? "" : String(l.countedQuantity))) } });
  const counted = useWatch({ control: form.control, name: "counted" });
  const [busy, setBusy] = useState<null | "save" | "post" | "cancel">(null);
  const [confirm, setConfirm] = useState<null | "post" | "cancel">(null);
  const endpoint = `/api/v1/tenants/${tenantId}/inventory/counts/${countId}`;

  async function save(): Promise<boolean> {
    const values = form.getValues("counted").map(parse);
    const bad = values.findIndex((v) => v === "invalid");
    if (bad >= 0) {
      form.setError(`counted.${bad}`, { message: "Isi bilangan bulat ≥ 0." });
      toast.error(`Jumlah untuk ${lines[bad].item} tidak valid.`);
      return false;
    }
    await api(`${endpoint}/lines`, {
      method: "PUT",
      body: { lines: lines.map((l, i) => ({ variantId: l.variantId, countedQuantity: values[i] === "invalid" ? null : values[i] })) },
    });
    form.reset(form.getValues());
    return true;
  }

  async function run(action: "save" | "post" | "cancel") {
    setBusy(action);
    try {
      if (action === "save") {
        if (await save()) toast.success("Hasil hitung disimpan.");
      } else if (action === "post") {
        if (!(await save())) return;
        const { result } = await api<{ result: { adjustedLines: number } }>(`${endpoint}/post`, { method: "POST" });
        toast.success(result.adjustedLines === 0 ? "Diposting. Tidak ada selisih stok." : `Diposting. ${result.adjustedLines} produk disesuaikan.`);
      } else {
        await api(`${endpoint}/cancel`, { method: "POST" });
        toast.success("Stok opname dibatalkan.");
      }
      router.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Terjadi kesalahan.");
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  const filled = counted.filter((c) => c.trim() !== "").length;

  return (
    <div className="space-y-4">
      {editable && (
        <p className="text-sm text-muted-foreground">
          Isi jumlah fisik yang Anda hitung. Baris yang dikosongkan tidak diubah. Selisih akhir dihitung terhadap stok saat posting, sehingga penjualan selama
          penghitungan tetap diperhitungkan.
        </p>
      )}
      <TableFrame>
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>Produk</TableHead>
              <TableHead className="text-right">Tercatat saat mulai</TableHead>
              <TableHead className="w-32 text-right">Jumlah fisik</TableHead>
              <TableHead className="text-right">{editable ? "Perkiraan selisih" : "Selisih diposting"}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => {
              const value = parse(counted[i] ?? "");
              const diff = editable ? (typeof value === "number" ? value - l.expectedOnHand : null) : l.postedDelta;
              return (
                <TableRow key={l.variantId}>
                  <TableCell card="title">
                    <div className="font-medium">{l.item}</div>
                    {l.sku && <div className="font-mono text-xs text-muted-foreground">{l.sku}</div>}
                  </TableCell>
                  <TableCell label="Tercatat saat mulai" className="text-right tabular-nums">{l.expectedOnHand}</TableCell>
                  <TableCell label="Jumlah fisik" className="text-right max-md:items-center">
                    {editable ? (
                      <Input
                        inputMode="numeric"
                        enterKeyHint="next"
                        className="ml-auto w-24 text-right max-md:w-28"
                        aria-label={`Jumlah fisik ${l.item}`}
                        aria-invalid={value === "invalid"}
                        {...form.register(`counted.${i}`)}
                      />
                    ) : (
                      <span className="tabular-nums">{l.countedQuantity ?? "—"}</span>
                    )}
                  </TableCell>
                  <TableCell card="aside" className={cn("text-right tabular-nums", diff !== null && diff < 0 && "text-destructive", diff !== null && diff > 0 && "text-primary")}>
                    {diff === null ? "—" : signed(diff)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableFrame>
      {editable && (
        <StickyActions className="justify-between">
          <Button variant="ghost" className="text-destructive max-md:order-last max-md:w-full" disabled={busy !== null} onClick={() => setConfirm("cancel")}>
            Batalkan stok opname
          </Button>
          <div className="flex items-center gap-2 max-md:w-full">
            <span className="text-xs text-muted-foreground max-md:mr-auto">
              {filled} dari {lines.length} terisi
            </span>
            <Button variant="outline" disabled={busy !== null} onClick={() => run("save")}>
              {busy === "save" ? "Menyimpan…" : "Simpan"}
            </Button>
            <Button disabled={busy !== null || filled === 0} onClick={() => setConfirm("post")}>
              Posting
            </Button>
          </div>
        </StickyActions>
      )}
      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "post" ? "Posting hasil stok opname?" : "Batalkan stok opname?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "post"
                ? "Stok setiap produk yang diisi akan disamakan dengan jumlah fisik, dan selisihnya dicatat permanen di riwayat stok. Tindakan ini tidak dapat dibatalkan."
                : "Hasil hitung tidak akan dipakai dan stok tidak berubah."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Kembali</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm === "cancel" ? "destructive" : "default"}
              disabled={busy !== null}
              onClick={() => confirm && run(confirm)}
            >
              {busy === "post" || busy === "cancel" ? "Memproses…" : confirm === "post" ? "Posting" : "Batalkan opname"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
