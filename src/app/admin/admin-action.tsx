"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api-client";

/**
 * A confirmed platform action: opens a dialog, optionally asks for a reason
 * (stored in the audit log), sends `body` + reason as JSON, refreshes.
 */
export function AdminAction({
  endpoint,
  method = "POST",
  body = {},
  label,
  title,
  description,
  submit,
  done,
  askReason = false,
  destructive = false,
  size = "default",
}: {
  endpoint: string;
  method?: "POST" | "PUT";
  body?: Record<string, unknown>;
  label: string;
  title: string;
  description: string;
  submit: string;
  done: string;
  askReason?: boolean;
  destructive?: boolean;
  size?: "default" | "sm";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await api(endpoint, { method, body: askReason ? { ...body, reason } : body });
      toast.success(done);
      setOpen(false);
      setReason("");
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant={destructive ? "destructive" : "outline"} size={size} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {askReason && (
            <div className="grid gap-2">
              <Label htmlFor="admin-reason">Alasan (tercatat di log audit)</Label>
              <Textarea id="admin-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Batal
            </Button>
            <Button variant={destructive ? "destructive" : "default"} onClick={run} disabled={busy || (askReason && !reason.trim())}>
              {submit}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Moves a tenant to another plan. */
export function PlanPicker({ endpoint, current, plans }: { endpoint: string; current: string | null; plans: { id: string; name: string }[] }) {
  const router = useRouter();
  const [planId, setPlanId] = useState(current ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await api(endpoint, { method: "PUT", body: { planId } });
      toast.success("Paket diubah.");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect aria-label="Paket" value={planId} onChange={(e) => setPlanId(e.target.value)}>
        {!current && <option value="">Pilih paket</option>}
        {plans.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </NativeSelect>
      <Button variant="outline" onClick={save} disabled={busy || !planId || planId === current}>
        Ubah paket
      </Button>
    </div>
  );
}

/** Permanent tenant deletion: the admin types the tenant's slug to confirm. */
export function PurgeTenantButton({ endpoint, slug, name }: { endpoint: string; slug: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await api(endpoint, { method: "DELETE", body: { confirmSlug: typed } });
      toast.success(`${name} dihapus permanen.`);
      router.replace("/admin/tenants");
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Gagal menghubungi server.");
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        Hapus permanen
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus {name} secara permanen?</DialogTitle>
            <DialogDescription>
              Semua data bisnis ini dihapus dan tidak bisa dikembalikan: produk, stok, pesanan, pelanggan, website, domain, dan gambar. Catatan di log audit
              platform tetap disimpan.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="purge-slug">
              Ketik <span className="font-mono font-semibold">{slug}</span> untuk konfirmasi
            </Label>
            <Input id="purge-slug" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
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
            <Button variant="destructive" onClick={run} disabled={busy || typed.trim() !== slug}>
              Hapus permanen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
