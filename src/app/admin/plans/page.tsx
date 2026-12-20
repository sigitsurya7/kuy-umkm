import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber, formatRupiah } from "@/lib/format";
import { requirePageAdmin } from "@/server/http/page-auth";
import { canAdmin } from "@/server/modules/platform/admin-context";
import { listPlans, type PlanView } from "@/server/modules/platform/plans.service";
import { PlanDialog, type PlanFormValues } from "./plan-dialog";

export const metadata: Metadata = { title: "Paket" };

const EMPTY: PlanFormValues = {
  code: "",
  name: "",
  priceMonthly: 0,
  isActive: true,
  entitlements: { maxProducts: null, maxStaff: null, maxWarehouses: null, customDomain: false, onlinePayments: false },
};

export default function PlansPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Plans />
    </Suspense>
  );
}

const lim = (n: number | null) => (n === null ? "∞" : formatNumber(n));

async function Plans() {
  const { admin } = await requirePageAdmin();
  const plans = await listPlans(admin);
  const manage = canAdmin(admin, "manage");
  const values = (p: PlanView): PlanFormValues | null =>
    p.entitlements ? { code: p.code, name: p.name, priceMonthly: p.priceMonthly, isActive: p.isActive, entitlements: p.entitlements } : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Paket langganan"
        description="Hak dan batas tiap paket. Harga hanya informasi: platform belum terhubung ke penagihan, jadi tidak ada yang ditagih otomatis."
        actions={manage && <PlanDialog planId={null} initial={EMPTY} />}
      />
      <TableFrame>
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>Paket</TableHead>
              <TableHead className="text-right">Harga/bulan</TableHead>
              <TableHead className="text-right">Produk</TableHead>
              <TableHead className="text-right">Gudang</TableHead>
              <TableHead className="text-right">Tim</TableHead>
              <TableHead>Fitur</TableHead>
              <TableHead className="text-right">Bisnis</TableHead>
              <TableHead className="w-20">
                <span className="sr-only">Tindakan</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.map((p) => {
              const v = values(p);
              return (
                <TableRow key={p.id}>
                  <TableCell card="title">
                    <span className="font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">{p.code}</span>
                    <span className="mt-1 flex gap-1">
                      {p.isDefault && <Badge variant="secondary">Default</Badge>}
                      {!p.isActive && <Badge variant="outline">Nonaktif</Badge>}
                    </span>
                  </TableCell>
                  <TableCell card="aside" className="text-right tabular-nums">
                    {formatRupiah(p.priceMonthly)}
                    <span className="block text-xs text-muted-foreground md:hidden">per bulan</span>
                  </TableCell>
                  {p.entitlements ? (
                    <>
                      <TableCell label="Produk" className="text-right tabular-nums">{lim(p.entitlements.maxProducts)}</TableCell>
                      <TableCell label="Gudang" className="text-right tabular-nums">{lim(p.entitlements.maxWarehouses)}</TableCell>
                      <TableCell label="Tim" className="text-right tabular-nums">{lim(p.entitlements.maxStaff)}</TableCell>
                      <TableCell label="Fitur" className="text-sm">
                        {[p.entitlements.customDomain && "Domain sendiri", p.entitlements.onlinePayments && "Bayar online"].filter(Boolean).join(", ") || "—"}
                      </TableCell>
                    </>
                  ) : (
                    <TableCell colSpan={4} card="full" className="text-sm text-destructive">
                      Data hak paket tidak valid di database.
                    </TableCell>
                  )}
                  <TableCell label="Bisnis" className="text-right tabular-nums">{formatNumber(p.tenantCount)}</TableCell>
                  <TableCell card={manage && v ? "actions" : "hidden"}>{manage && v && <PlanDialog planId={p.id} initial={v} isDefault={p.isDefault} />}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableFrame>
    </div>
  );
}
