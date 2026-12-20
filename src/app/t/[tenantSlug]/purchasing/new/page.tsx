import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, NoAccess, PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenant } from "@/server/http/page-auth";
import { listTrackedVariants } from "@/server/modules/inventory/stock.service";
import { listSuppliers } from "@/server/modules/inventory/supplier.service";
import { listWarehouses } from "@/server/modules/inventory/warehouse.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { PurchaseOrderForm } from "../purchase-order-form";

export const metadata: Metadata = { title: "Buat pesanan pembelian" };

export default function NewPurchaseOrderPage({ params }: PageProps<"/t/[tenantSlug]/purchasing/new">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <NewPurchaseOrder params={params} />
    </Suspense>
  );
}

async function NewPurchaseOrder({ params }: { params: PageProps<"/t/[tenantSlug]/purchasing/new">["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "purchasing.manage")) return <NoAccess title="Buat pesanan pembelian" />;
  const [suppliers, warehouses, variants] = await Promise.all([
    listSuppliers(ctx, { activeOnly: true }),
    listWarehouses(ctx, { activeOnly: true }),
    listTrackedVariants(ctx),
  ]);
  const missing = [
    suppliers.length === 0 && "pemasok aktif",
    warehouses.length === 0 && "gudang aktif",
    variants.length === 0 && "produk dengan stok dilacak",
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader title="Buat pesanan pembelian" />
      {missing.length > 0 ? (
        <EmptyState title={`Belum ada ${missing.join(", ")}.`}>
          {suppliers.length === 0 && (
            <Link className="underline" href={`/t/${ctx.tenantSlug}/purchasing/suppliers`}>
              Tambah pemasok
            </Link>
          )}
        </EmptyState>
      ) : (
        <PurchaseOrderForm
          tenantId={ctx.tenantId}
          tenantSlug={ctx.tenantSlug}
          suppliers={suppliers.map((s) => ({ id: s.id, label: s.name }))}
          warehouses={warehouses.map((w) => ({ id: w.id, label: w.name }))}
          defaultWarehouseId={warehouses.find((w) => w.isDefault)?.id}
          variants={variants.map((v) => ({ id: v.id, label: v.sku ? `${v.label} (${v.sku})` : v.label }))}
          order={null}
        />
      )}
    </div>
  );
}
