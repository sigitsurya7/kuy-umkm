"use client";

import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api-client";
import { formatRupiah } from "@/lib/format";

type Provider = "MIDTRANS" | "XENDIT";
const PROVIDER_LABEL: Record<Provider, string> = { MIDTRANS: "Midtrans", XENDIT: "Xendit" };

function errorText(e: unknown) {
  if (!(e instanceof ApiError)) return "Terjadi kesalahan.";
  const first = e.fields && Object.values(e.fields).find((v) => v && v.length)?.[0];
  return first ? `${e.message} ${first}` : e.message;
}

// ─── Checkout settings ──────────────────────────────────────────────────────

export type SettingsValue = {
  checkoutEnabled: boolean;
  whatsappEnabled: boolean;
  onlineProvider: Provider | null;
  whatsappHoldHours: number;
  paymentWindowMinutes: number;
  checkoutNote: string | null;
};

export function CheckoutSettingsForm({
  endpoint,
  initial,
  savedProviders,
  hasWhatsappNumber,
  profileHref,
}: {
  endpoint: string;
  initial: SettingsValue;
  savedProviders: Provider[];
  hasWhatsappNumber: boolean;
  profileHref: string;
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(endpoint, { method: "PUT", body: { ...v, checkoutNote: v.checkoutNote ?? "" } });
      toast.success("Pengaturan penjualan disimpan.");
      router.refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-5 rounded-xl border p-4 md:rounded-lg">
      <Label className="flex items-start gap-3 font-normal">
        <Checkbox checked={v.checkoutEnabled} onCheckedChange={(c) => setV({ ...v, checkoutEnabled: c === true })} className="mt-0.5" />
        <span>
          <span className="block font-medium">Terima pesanan di website</span>
          <span className="block text-sm text-muted-foreground">Menampilkan tombol “Tambah ke keranjang” dan halaman checkout.</span>
        </span>
      </Label>

      <fieldset className="space-y-3" disabled={!v.checkoutEnabled}>
        <legend className="mb-2 text-sm font-medium">Cara memesan</legend>
        <Label className="flex items-start gap-3 font-normal">
          <Checkbox checked={v.whatsappEnabled} onCheckedChange={(c) => setV({ ...v, whatsappEnabled: c === true })} className="mt-0.5" />
          <span>
            <span className="block">Pesan lewat WhatsApp</span>
            <span className="block text-sm text-muted-foreground">
              Pesanan masuk dengan status menunggu; Anda konfirmasi dan atur pembayaran lewat WhatsApp.
              {!hasWhatsappNumber && (
                <>
                  {" "}
                  Nomor WhatsApp belum diisi di{" "}
                  <a href={profileHref} className="underline">
                    Profil bisnis
                  </a>
                  .
                </>
              )}
            </span>
          </span>
        </Label>
        <div className="grid gap-2 sm:max-w-sm">
          <Label htmlFor="provider">Pembayaran online</Label>
          <NativeSelect
            id="provider"
            value={v.onlineProvider ?? ""}
            onChange={(e) => setV({ ...v, onlineProvider: e.target.value === "MIDTRANS" || e.target.value === "XENDIT" ? e.target.value : null })}
          >
            <option value="">Tidak aktif</option>
            {savedProviders.map((p) => (
              <option key={p} value={p}>
                {PROVIDER_LABEL[p]}
              </option>
            ))}
          </NativeSelect>
          {savedProviders.length === 0 && <p className="text-sm text-muted-foreground">Simpan kunci API Midtrans atau Xendit di bawah untuk mengaktifkan.</p>}
        </div>
      </fieldset>

      <div className="grid gap-4 *:min-w-0 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="hold">Batas konfirmasi pesanan WhatsApp (jam)</Label>
          <Input id="hold" type="number" min={1} max={168} value={v.whatsappHoldHours} onChange={(e) => setV({ ...v, whatsappHoldHours: Number(e.target.value) })} />
          <p className="text-xs text-muted-foreground">Stok ditahan selama ini; lewat dari itu pesanan kedaluwarsa.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="window">Batas waktu pembayaran online (menit)</Label>
          <Input id="window" type="number" min={15} max={1440} value={v.paymentWindowMinutes} onChange={(e) => setV({ ...v, paymentWindowMinutes: Number(e.target.value) })} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="note">Catatan di halaman keranjang (opsional)</Label>
        <Textarea id="note" value={v.checkoutNote ?? ""} onChange={(e) => setV({ ...v, checkoutNote: e.target.value })} placeholder="Contoh: Pesanan dikirim setiap hari kerja pukul 15.00." />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Menyimpan…" : "Simpan pengaturan"}
      </Button>
    </form>
  );
}

// ─── Shipping methods ───────────────────────────────────────────────────────

export type ShippingMethodRow = {
  id: string;
  name: string;
  kind: "PICKUP" | "DELIVERY";
  fee: number | null;
  description: string | null;
  areas: string[];
  position: number;
  isActive: boolean;
};

type MethodDraft = { name: string; kind: "PICKUP" | "DELIVERY"; fee: string; description: string; areas: string; position: number; isActive: boolean };

const emptyDraft: MethodDraft = { name: "", kind: "DELIVERY", fee: "", description: "", areas: "", position: 0, isActive: true };

export function ShippingMethods({ endpoint, methods }: { endpoint: string; methods: ShippingMethodRow[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string | null; draft: MethodDraft } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open(m: ShippingMethodRow | null) {
    setError(null);
    setEditing({
      id: m?.id ?? null,
      draft: m
        ? { name: m.name, kind: m.kind, fee: m.fee === null ? "" : String(m.fee), description: m.description ?? "", areas: m.areas.join(", "), position: m.position, isActive: m.isActive }
        : { ...emptyDraft, position: methods.length },
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const d = editing.draft;
    const digits = d.fee.replace(/\D/g, "");
    const body = {
      name: d.name,
      kind: d.kind,
      fee: d.kind === "PICKUP" ? 0 : digits === "" ? null : Number(digits),
      description: d.description,
      areas: d.areas
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean),
      position: d.position,
      isActive: d.isActive,
    };
    setBusy(true);
    setError(null);
    try {
      await api(editing.id ? `${endpoint}/${editing.id}` : endpoint, { method: editing.id ? "PUT" : "POST", body });
      toast.success("Cara pengiriman disimpan.");
      setEditing(null);
      router.refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(m: ShippingMethodRow) {
    if (!window.confirm(`Hapus "${m.name}"? Pesanan lama tetap menyimpan datanya.`)) return;
    try {
      await api(`${endpoint}/${m.id}`, { method: "DELETE" });
      toast.success("Cara pengiriman dihapus.");
      router.refresh();
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  const d = editing?.draft;
  const set = (patch: Partial<MethodDraft>) => editing && setEditing({ ...editing, draft: { ...editing.draft, ...patch } });

  return (
    <div className="space-y-3">
      {methods.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada cara pengiriman. Produk fisik tidak bisa dipesan sebelum ada minimal satu.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {methods.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3 p-3 text-sm">
              <div>
                <p className="font-medium">
                  {m.name} {!m.isActive && <Badge variant="outline">Nonaktif</Badge>}
                </p>
                <p className="text-muted-foreground">
                  {m.kind === "PICKUP" ? "Ambil sendiri · gratis" : m.fee === null ? "Diantar · ongkir dikonfirmasi lewat WhatsApp" : `Diantar · ${m.fee === 0 ? "gratis" : formatRupiah(m.fee)}`}
                  {m.areas.length > 0 && ` · ${m.areas.join(", ")}`}
                </p>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" aria-label={`Ubah ${m.name}`} onClick={() => open(m)}>
                  <Pencil />
                </Button>
                <Button variant="ghost" size="icon" aria-label={`Hapus ${m.name}`} onClick={() => remove(m)}>
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" onClick={() => open(null)}>
        <Plus />
        Tambah cara pengiriman
      </Button>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          {d && (
            <form onSubmit={save} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{editing?.id ? "Ubah cara pengiriman" : "Tambah cara pengiriman"}</DialogTitle>
                <DialogDescription>Ongkir dihitung tetap per pesanan. Belum ada integrasi tarif kurir.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="m-name">Nama</Label>
                <Input id="m-name" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Kurir toko, JNE Reguler, Ambil di toko…" />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="m-kind">Jenis</Label>
                <NativeSelect id="m-kind" value={d.kind} onChange={(e) => set({ kind: e.target.value === "PICKUP" ? "PICKUP" : "DELIVERY" })}>
                  <option value="DELIVERY">Diantar ke alamat pembeli</option>
                  <option value="PICKUP">Ambil sendiri</option>
                </NativeSelect>
              </div>
              {d.kind === "DELIVERY" && (
                <>
                  <div className="grid gap-2">
                    <Label htmlFor="m-fee">Ongkir (Rp)</Label>
                    <Input id="m-fee" inputMode="numeric" value={d.fee} onChange={(e) => set({ fee: e.target.value })} placeholder="Kosongkan bila ongkir dikonfirmasi per pesanan" />
                    <p className="text-xs text-muted-foreground">Kosong = Anda menetapkan ongkir setelah pesanan masuk (hanya untuk pesanan WhatsApp).</p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="m-areas">Kota yang dilayani (opsional)</Label>
                    <Input id="m-areas" value={d.areas} onChange={(e) => set({ areas: e.target.value })} placeholder="bandung, cimahi" />
                    <p className="text-xs text-muted-foreground">Pisahkan dengan koma. Kosong = semua kota.</p>
                  </div>
                </>
              )}
              <div className="grid gap-2">
                <Label htmlFor="m-desc">Keterangan (opsional)</Label>
                <Input id="m-desc" value={d.description} onChange={(e) => set({ description: e.target.value })} />
              </div>
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={d.isActive} onCheckedChange={(c) => set({ isActive: c === true })} />
                Aktif
              </Label>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Menyimpan…" : "Simpan"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Payment credentials (owner only) ───────────────────────────────────────

export type CredentialRow = { provider: Provider; mode: "SANDBOX" | "PRODUCTION"; hint: string | null; updatedAt: string };

const SECRET_FIELDS: Record<Provider, { key: string; label: string; help: string }[]> = {
  MIDTRANS: [{ key: "serverKey", label: "Server key", help: "Dasbor Midtrans → Settings → Access Keys." }],
  XENDIT: [
    { key: "secretKey", label: "Secret key", help: "Dasbor Xendit → Settings → API Keys (izin tulis Money-in)." },
    { key: "callbackToken", label: "Token verifikasi callback", help: "Dasbor Xendit → Settings → Webhooks → Verification token." },
  ],
};

export function PaymentCredentials({ endpoint, credentials, webhookUrls }: { endpoint: string; credentials: CredentialRow[]; webhookUrls: Record<Provider, string> }) {
  return (
    <div className="grid gap-4 *:min-w-0 lg:grid-cols-2">
      {(["MIDTRANS", "XENDIT"] as const).map((p) => (
        <CredentialCard key={p} endpoint={endpoint} provider={p} saved={credentials.find((c) => c.provider === p) ?? null} webhookUrl={webhookUrls[p]} />
      ))}
    </div>
  );
}

function CredentialCard({ endpoint, provider, saved, webhookUrl }: { endpoint: string; provider: Provider; saved: CredentialRow | null; webhookUrl: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"SANDBOX" | "PRODUCTION">(saved?.mode ?? "SANDBOX");
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(endpoint, { method: "PUT", body: { provider, mode, secrets } });
      setSecrets({});
      toast.success(`Kunci ${PROVIDER_LABEL[provider]} disimpan terenkripsi.`);
      router.refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Hapus kunci ${PROVIDER_LABEL[provider]}?`)) return;
    try {
      await api(`${endpoint}/${provider.toLowerCase()}`, { method: "DELETE" });
      toast.success("Kunci dihapus.");
      router.refresh();
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border p-4 md:rounded-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{PROVIDER_LABEL[provider]}</h3>
        {saved ? <Badge variant="secondary">{`Tersimpan · ${saved.mode === "SANDBOX" ? "Sandbox" : "Produksi"}${saved.hint ? ` · …${saved.hint}` : ""}`}</Badge> : <Badge variant="outline">Belum diatur</Badge>}
      </div>
      <div className="grid gap-1 text-sm *:min-w-0">
        <span className="text-muted-foreground">URL notifikasi (isi di dasbor {PROVIDER_LABEL[provider]}):</span>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs max-md:py-2 max-md:break-all max-md:whitespace-normal">{webhookUrl}</code>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Salin URL notifikasi"
            onClick={() => navigator.clipboard.writeText(webhookUrl).then(() => toast.success("URL disalin."), () => toast.error("Gagal menyalin."))}
          >
            <Copy />
          </Button>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${provider}-mode`}>Mode</Label>
        <NativeSelect id={`${provider}-mode`} value={mode} onChange={(e) => setMode(e.target.value === "PRODUCTION" ? "PRODUCTION" : "SANDBOX")}>
          <option value="SANDBOX">Sandbox (uji coba)</option>
          <option value="PRODUCTION">Produksi</option>
        </NativeSelect>
      </div>
      {SECRET_FIELDS[provider].map((f) => (
        <div key={f.key} className="grid gap-2">
          <Label htmlFor={`${provider}-${f.key}`}>{f.label}</Label>
          <Input
            id={`${provider}-${f.key}`}
            type="password"
            autoComplete="off"
            value={secrets[f.key] ?? ""}
            onChange={(e) => setSecrets({ ...secrets, [f.key]: e.target.value })}
            placeholder={saved ? "Isi untuk mengganti" : undefined}
          />
          <p className="text-xs text-muted-foreground">{f.help}</p>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Menyimpan…" : saved ? "Ganti kunci" : "Simpan kunci"}
        </Button>
        {saved && (
          <Button type="button" variant="ghost" className="text-destructive" onClick={remove}>
            Hapus
          </Button>
        )}
      </div>
    </form>
  );
}
