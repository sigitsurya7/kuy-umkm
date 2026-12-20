import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBytes, formatDateTime, formatNumber, formatRupiah } from "@/lib/format";
import { loadOr404, requirePageAdmin } from "@/server/http/page-auth";
import { canAdmin } from "@/server/modules/platform/admin-context";
import { listPlans } from "@/server/modules/platform/plans.service";
import { getTenantDetail } from "@/server/modules/platform/tenants.service";
import { AdminAction, PlanPicker, PurgeTenantButton } from "../../admin-action";

export const metadata: Metadata = { title: "Detail bisnis" };

type Props = PageProps<"/admin/tenants/[tenantId]">;

const ROLE: Record<string, string> = { OWNER: "Pemilik", ADMIN: "Admin", STAFF: "Staf" };
const DOMAIN_STATUS: Record<string, string> = { ACTIVE: "Aktif", PENDING_VERIFICATION: "Menunggu verifikasi", FAILED: "Gagal", DISABLED: "Nonaktif" };

export default function TenantDetailPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Detail {...props} />
    </Suspense>
  );
}

function limit(used: number, max: number | null | undefined) {
  return max === null || max === undefined ? `${formatNumber(used)} (tanpa batas)` : `${formatNumber(used)} dari ${formatNumber(max)}`;
}

async function Detail({ params }: Props) {
  const { admin } = await requirePageAdmin();
  const t = await loadOr404((await params).tenantId, (id) => getTenantDetail(admin, id));
  const manage = canAdmin(admin, "manage");
  const plans = manage ? (await listPlans(admin)).filter((p) => p.isActive) : [];
  const e = t.plan?.entitlements;
  const base = `/api/v1/admin/tenants/${t.id}`;

  return (
    <div className="space-y-8">
      <PageHeader
        title={t.name}
        description={
          <>
            {t.slug} · dibuat {formatDateTime(t.createdAt)} ·{" "}
            <Link href={`/admin/audit?tenantId=${t.id}`} className="hover:underline">
              lihat log audit
            </Link>
          </>
        }
        actions={
          manage &&
          (t.status === "ACTIVE" ? (
            <AdminAction
              endpoint={`${base}/suspend`}
              label="Tangguhkan"
              title={`Tangguhkan ${t.name}?`}
              description="Website dan dasbor bisnis ini langsung tidak bisa diakses. Data tidak dihapus, dan pembayaran yang masuk dari penyedia tetap dicatat."
              submit="Tangguhkan"
              done="Bisnis ditangguhkan."
              askReason
              destructive
            />
          ) : (
            <>
              <PurgeTenantButton endpoint={base} slug={t.slug} name={t.name} />
              <AdminAction
                endpoint={`${base}/reactivate`}
                label="Aktifkan kembali"
                title={`Aktifkan kembali ${t.name}?`}
                description="Website dan dasbor bisnis ini dapat diakses lagi."
                submit="Aktifkan"
                done="Bisnis diaktifkan kembali."
              />
            </>
          ))
        }
      />

      {t.status === "SUSPENDED" && (
        <div role="status" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          Ditangguhkan {t.suspendedAt && formatDateTime(t.suspendedAt)}. Alasan: {t.suspendedReason ?? "—"}
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-medium">Paket & batas</h2>
        <p className="text-sm">
          Paket saat ini: <span className="font-medium">{t.plan?.name ?? "—"}</span>
          {t.plan && !e && <span className="ml-2 text-destructive">(data hak paket tidak valid; periksa halaman Paket)</span>}
        </p>
        {manage && <PlanPicker endpoint={`${base}/plan`} current={t.plan?.id ?? null} plans={plans.map((p) => ({ id: p.id, name: p.name }))} />}
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 lg:grid-cols-3">
          <Item label="Produk" value={limit(t.usage.products, e?.maxProducts)} />
          <Item label="Gudang" value={limit(t.usage.warehouses, e?.maxWarehouses)} />
          <Item label="Anggota tim (selain pemilik)" value={limit(t.usage.staff, e?.maxStaff)} />
          <Item label="Domain sendiri" value={e ? (e.customDomain ? "Termasuk" : "Tidak termasuk") : "—"} />
          <Item label="Pembayaran online" value={e ? (e.onlinePayments ? "Termasuk" : "Tidak termasuk") : "—"} />
          <Item label="Gambar" value={`${formatNumber(t.usage.mediaCount)} · ${formatBytes(t.usage.mediaBytes)}`} />
        </dl>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium">Aktivitas</h2>
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 lg:grid-cols-4">
          <Item label="Website" value={t.websitePublished ? "Sudah terbit" : "Belum terbit"} />
          <Item label="Pesanan (total)" value={formatNumber(t.usage.ordersTotal)} />
          <Item label="Pesanan (30 hari)" value={formatNumber(t.usage.orders30d)} />
          <Item label="Pesanan lunas (30 hari)" value={formatRupiah(t.usage.paidRevenue30d)} />
        </dl>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium">Domain</h2>
        <ul className="divide-y rounded-lg border">
          {t.domains.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="font-medium">{d.hostname}</span>
              <span className="flex gap-2">
                {d.isPrimary && <Badge variant="secondary">Utama</Badge>}
                <Badge variant="outline">{d.type === "CUSTOM" ? "Domain sendiri" : "Subdomain platform"}</Badge>
                <Badge variant={d.status === "ACTIVE" ? "default" : "outline"}>{DOMAIN_STATUS[d.status] ?? d.status}</Badge>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium">Anggota</h2>
        <ul className="divide-y rounded-lg border">
          {t.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span>
                <span className="font-medium">{m.name}</span> <span className="text-muted-foreground">{m.email}</span>
              </span>
              <span className="flex gap-2">
                <Badge variant="outline">{ROLE[m.role] ?? m.role}</Badge>
                {m.userStatus !== "ACTIVE" && <Badge variant="destructive">Akun nonaktif</Badge>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-background px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{value}</dd>
    </div>
  );
}
