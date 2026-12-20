"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api-client";

export type PlanFormValues = {
  code: string;
  name: string;
  priceMonthly: number;
  isActive: boolean;
  entitlements: { maxProducts: number | null; maxStaff: number | null; maxWarehouses: number | null; customDomain: boolean; onlinePayments: boolean };
};

type Limit = "maxProducts" | "maxStaff" | "maxWarehouses";
const LIMITS: { key: Limit; label: string }[] = [
  { key: "maxProducts", label: "Maks. produk" },
  { key: "maxWarehouses", label: "Maks. gudang" },
  { key: "maxStaff", label: "Maks. anggota tim (selain pemilik)" },
];

const toText = (n: number | null) => (n === null ? "" : String(n));
const toLimit = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\D/g, "")));

/** Create (planId null) or edit a plan. Empty limit fields mean unlimited. */
export function PlanDialog({ planId, initial, isDefault }: { planId: string | null; initial: PlanFormValues; isDefault?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [limits, setLimits] = useState<Record<Limit, string>>({
    maxProducts: toText(initial.entitlements.maxProducts),
    maxStaff: toText(initial.entitlements.maxStaff),
    maxWarehouses: toText(initial.entitlements.maxWarehouses),
  });
  const [price, setPrice] = useState(String(initial.priceMonthly));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    const entitlements = {
      ...v.entitlements,
      maxProducts: toLimit(limits.maxProducts),
      maxStaff: toLimit(limits.maxStaff),
      maxWarehouses: toLimit(limits.maxWarehouses),
    };
    const body = { name: v.name, priceMonthly: Number(price.replace(/\D/g, "") || "0"), isActive: v.isActive, entitlements };
    try {
      if (planId) await api(`/api/v1/admin/plans/${planId}`, { method: "PUT", body });
      else await api("/api/v1/admin/plans", { method: "POST", body: { ...body, code: v.code } });
      toast.success(planId ? "Paket disimpan." : "Paket dibuat.");
      setOpen(false);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError) {
        const fields = e.details?.fields as Record<string, string[]> | undefined;
        const first = fields ? Object.entries(fields)[0] : undefined;
        setError(first ? `${first[0]}: ${first[1][0]}` : e.message);
      } else setError("Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant={planId ? "outline" : "default"} size={planId ? "sm" : "default"} onClick={() => setOpen(true)}>
        {planId ? "Ubah" : "Tambah paket"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{planId ? `Ubah paket ${initial.name}` : "Tambah paket"}</DialogTitle>
            <DialogDescription>Perubahan hak paket berlaku untuk semua bisnis di paket ini pada permintaan berikutnya. Kolom batas yang kosong berarti tanpa batas.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {!planId && (
              <div className="grid gap-1.5">
                <Label htmlFor="plan-code">Kode</Label>
                <Input id="plan-code" value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} placeholder="mis. pro" />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="plan-name">Nama</Label>
              <Input id="plan-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="plan-price">Harga per bulan (Rp)</Label>
              <Input id="plan-price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            {LIMITS.map((l) => (
              <div key={l.key} className="grid gap-1.5">
                <Label htmlFor={`plan-${l.key}`}>{l.label}</Label>
                <Input
                  id={`plan-${l.key}`}
                  inputMode="numeric"
                  placeholder="Tanpa batas"
                  value={limits[l.key]}
                  onChange={(e) => setLimits({ ...limits, [l.key]: e.target.value })}
                />
              </div>
            ))}
          </div>
          <div className="grid gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={v.entitlements.customDomain} onCheckedChange={(c) => setV({ ...v, entitlements: { ...v.entitlements, customDomain: c === true } })} />
              Domain sendiri
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={v.entitlements.onlinePayments} onCheckedChange={(c) => setV({ ...v, entitlements: { ...v.entitlements, onlinePayments: c === true } })} />
              Pembayaran online
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={v.isActive} disabled={isDefault} onCheckedChange={(c) => setV({ ...v, isActive: c === true })} />
              Paket aktif (bisa dipilih untuk bisnis){isDefault && " — paket default selalu aktif"}
            </label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Batal
            </Button>
            <Button onClick={save} disabled={busy}>
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
