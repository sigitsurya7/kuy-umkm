"use client";

import { AlertTriangle, CheckCircle2, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";

type Domain = {
  id: string;
  hostname: string;
  type: "PLATFORM_SUBDOMAIN" | "CUSTOM";
  status: "PENDING_VERIFICATION" | "ACTIVE" | "FAILED" | "DISABLED";
  isPrimary: boolean;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  lastCheckError: string | null;
  txt: { name: string; value: string } | null;
};
type Targets = { cname: string | null; a: string[] };
type Routing = { ok: boolean; found: { cname: string[]; a: string[] }; configured: boolean };

const STATUS: Record<Domain["status"], { label: string; variant: "success" | "warning" | "outline" | "destructive" }> = {
  ACTIVE: { label: "Aktif", variant: "success" },
  PENDING_VERIFICATION: { label: "Menunggu verifikasi", variant: "warning" },
  FAILED: { label: "Verifikasi gagal", variant: "destructive" },
  DISABLED: { label: "Nonaktif", variant: "outline" },
};

export function DomainManager({ endpoint, domains, targets, entitled }: { endpoint: string; domains: Domain[]; targets: Targets; entitled: boolean }) {
  const router = useRouter();
  const [hostname, setHostname] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [routing, setRouting] = useState<Record<string, Routing>>({});
  const [removing, setRemoving] = useState<Domain | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy("add");
    setError(null);
    try {
      await api(endpoint, { method: "POST", body: { hostname } });
      setHostname("");
      toast.success("Domain ditambahkan. Ikuti langkah DNS di bawah.");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? (fieldError(err) ?? err.message) : "Gagal menghubungi server.");
    } finally {
      setBusy(null);
    }
  }

  async function act(d: Domain, action: "verify" | "primary" | "remove") {
    setBusy(`${action}:${d.id}`);
    try {
      if (action === "verify") {
        const res = await api<{ domain: Domain; routing: Routing }>(`${endpoint}/${d.id}/verify`, { method: "POST" });
        setRouting((r) => ({ ...r, [d.id]: res.routing }));
        if (res.domain.status === "ACTIVE" && d.status !== "ACTIVE") toast.success("Kepemilikan terbukti. Domain aktif.");
        else if (res.domain.status !== "ACTIVE") toast.error(res.domain.lastCheckError ?? "Data DNS belum ditemukan.");
        else toast.success("Pemeriksaan DNS selesai.");
      } else if (action === "primary") {
        await api(`${endpoint}/${d.id}/primary`, { method: "POST" });
        toast.success(`${d.hostname} sekarang domain utama.`);
      } else {
        await api(`${endpoint}/${d.id}`, { method: "DELETE" });
        toast.success("Domain dihapus.");
        setRemoving(null);
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Gagal menghubungi server.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <ul className="space-y-3">
        {domains.map((d) => (
          <li key={d.id} className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{d.hostname}</p>
                <p className="text-xs text-muted-foreground">{d.type === "CUSTOM" ? "Domain sendiri" : "Subdomain platform"}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {d.isPrimary && <Badge variant="secondary">Utama</Badge>}
                <Badge variant={STATUS[d.status].variant}>{STATUS[d.status].label}</Badge>
              </div>
            </div>

            {d.txt && (
              <div className="space-y-2 rounded-md bg-muted/50 p-3 text-sm">
                <p className="font-medium">Langkah 1 — buktikan kepemilikan</p>
                <p className="text-muted-foreground">Di pengelola DNS domain Anda, buat data berikut lalu tekan “Periksa DNS”. Perubahan DNS bisa memerlukan beberapa menit hingga beberapa jam; sistem juga memeriksa ulang secara otomatis.</p>
                <DnsRecord type="TXT" name={d.txt.name} value={d.txt.value} />
              </div>
            )}

            {d.type === "CUSTOM" && (targets.cname || targets.a.length > 0) && (
              <div className="space-y-2 rounded-md bg-muted/50 p-3 text-sm">
                <p className="font-medium">{d.txt ? "Langkah 2 — arahkan domain ke platform" : "Arahkan domain ke platform"}</p>
                {isApex(d.hostname) ? (
                  targets.a.map((ip) => <DnsRecord key={ip} type="A" name={d.hostname} value={ip} />)
                ) : targets.cname ? (
                  <DnsRecord type="CNAME" name={d.hostname} value={targets.cname} />
                ) : (
                  targets.a.map((ip) => <DnsRecord key={ip} type="A" name={d.hostname} value={ip} />)
                )}
                <p className="text-xs text-muted-foreground">Sertifikat HTTPS dibuat otomatis setelah domain aktif dan sudah mengarah ke platform.</p>
              </div>
            )}

            {routing[d.id] && <RoutingResult routing={routing[d.id]} />}

            {d.lastCheckError && d.status !== "ACTIVE" && <p className="text-sm text-destructive">{d.lastCheckError}</p>}
            {(d.lastCheckedAt || d.verifiedAt) && (
              <p className="text-xs text-muted-foreground">
                {d.verifiedAt && `Terverifikasi ${formatDateTime(d.verifiedAt)}. `}
                {d.lastCheckedAt && `Diperiksa terakhir ${formatDateTime(d.lastCheckedAt)}.`}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {d.type === "CUSTOM" && (
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => act(d, "verify")}>
                  Periksa DNS
                </Button>
              )}
              {d.status === "ACTIVE" && !d.isPrimary && (
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => act(d, "primary")}>
                  Jadikan utama
                </Button>
              )}
              {d.type === "CUSTOM" && (
                <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => setRemoving(d)}>
                  Hapus
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {entitled ? (
        <form onSubmit={add} className="space-y-2 rounded-lg border p-4">
          <Label htmlFor="new-domain">Tambah domain sendiri</Label>
          <div className="flex flex-wrap gap-2">
            <Input id="new-domain" value={hostname} onChange={(e) => setHostname(e.target.value)} placeholder="tokoanda.com" className="max-w-sm" aria-invalid={!!error} />
            <Button type="submit" disabled={busy !== null || !hostname.trim()}>
              Tambah
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <p className="text-xs text-muted-foreground">Domain harus sudah Anda beli di penyedia domain. Gunakan tanpa “https://”.</p>
        </form>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Domain sendiri tidak termasuk dalam paket Anda.</p>
      )}

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus {removing?.hostname}?</AlertDialogTitle>
            <AlertDialogDescription>
              Website tidak lagi bisa dibuka lewat domain ini.{removing?.isPrimary && " Subdomain platform kembali menjadi domain utama."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => removing && act(removing, "remove")}>
              Hapus domain
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Two labels ("toko.com") or a known two-part suffix ("toko.co.id") is an apex: no CNAME allowed there. */
function isApex(hostname: string) {
  const labels = hostname.split(".");
  const secondLevel = new Set(["co", "or", "ac", "go", "my", "web", "sch", "biz", "net", "com"]);
  return labels.length === 2 || (labels.length === 3 && secondLevel.has(labels[1]) && labels[2].length === 2);
}

function fieldError(err: ApiError): string | null {
  const fields = err.details?.fields as Record<string, string[]> | undefined;
  return fields?.hostname?.[0] ?? null;
}

function DnsRecord({ type, name, value }: { type: string; name: string; value: string }) {
  return (
    <dl className="grid gap-1 rounded border bg-background p-2 font-mono text-xs sm:grid-cols-[4rem_1fr_auto] sm:items-center">
      <dt className="sr-only">Tipe</dt>
      <dd className="font-semibold">{type}</dd>
      <dt className="sr-only">Nama dan nilai</dt>
      <dd className="min-w-0 break-all">
        {name}
        <span className="block text-muted-foreground">{value}</span>
      </dd>
      <dd>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Nilai disalin."))}
          aria-label={`Salin nilai ${type}`}
        >
          <Copy />
        </Button>
      </dd>
    </dl>
  );
}

function RoutingResult({ routing }: { routing: Routing }) {
  if (!routing.configured) return <p className="text-sm text-muted-foreground">Tujuan DNS platform belum dikonfigurasi oleh admin, jadi pengarahan domain tidak bisa diperiksa.</p>;
  const found = [...routing.found.cname.map((c) => `CNAME ${c}`), ...routing.found.a.map((a) => `A ${a}`)].join(", ") || "tidak ada";
  return routing.ok ? (
    <p className="flex items-center gap-1.5 text-sm font-medium text-success"><CheckCircle2 className="size-4" aria-hidden /> Domain sudah mengarah ke platform.</p>
  ) : (
    <p className="flex items-center gap-1.5 text-sm font-medium text-warning"><AlertTriangle className="size-4 shrink-0" aria-hidden /> Domain belum mengarah ke platform (ditemukan: {found}).</p>
  );
}
