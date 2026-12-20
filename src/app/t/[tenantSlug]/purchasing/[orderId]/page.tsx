import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTime, formatRupiah } from "@/lib/format";
import { loadOr404, requirePageTenant } from "@/server/http/page-auth";
import { PO_STATUS_LABEL } from "@/server/modules/inventory/labels";
import { getPurchaseOrder } from "@/server/modules/inventory/purchase-order.service";
import { listTrackedVariants } from "@/server/modules/inventory/stock.service";
import { listSuppliers } from "@/server/modules/inventory/supplier.service";
import { listWarehouses } from "@/server/modules/inventory/warehouse.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { OrderStatusActions, ReceiveGoods } from "../order-actions";
import { PurchaseOrderForm } from "../purchase-order-form";

export const metadata: Metadata = { title: "Pesanan pembelian" };

type Props = PageProps<"/t/[tenantSlug]/purchasing/[orderId]">;

export default function PurchaseOrderPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <PurchaseOrder params={params} />
    </Suspense>
  );
}

async function PurchaseOrder({ params }: { params: Props["params"] }) {
  const { tenantSlug, orderId } = await params;
  const { ctx } = await requirePageTenant(tenantSlug);
  if (!can(ctx, "purchasing.manage")) return <NoAccess title="Pesanan pembelian" />;
  const po = await loadOr404(orderId, (id) => getPurchaseOrder(ctx, id));
  const endpoint = `/api/v1/tenants/${ctx.tenantId}/purchase-orders/${po.id}`;
  const isDraft = po.status === "DRAFT";
  const receivable = (po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED") && can(ctx, "inventory.adjust");

  const editor = isDraft
    ? await Promise.all([listSuppliers(ctx), listWarehouses(ctx, { activeOnly: true }), listTrackedVariants(ctx)])
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Pesanan ${po.number}`}
        description={
          <>
            {po.supplierName} · diterima di {po.warehouseName}
            {po.expectedAt && ` · perkiraan tiba ${formatDate(po.expectedAt)}`}
            {po.orderedAt && ` · dipesan ${formatDateTime(po.orderedAt)}`}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{PO_STATUS_LABEL[po.status]}</Badge>
            <OrderStatusActions endpoint={endpoint} canOrder={isDraft} canCancel={isDraft || po.status === "ORDERED"} />
          </div>
        }
      />

      {editor ? (
        <PurchaseOrderForm
          tenantId={ctx.tenantId}
          tenantSlug={ctx.tenantSlug}
          // Inactive suppliers stay selectable only if already chosen.
          suppliers={editor[0].filter((s) => s.isActive || s.id === po.supplierId).map((s) => ({ id: s.id, label: s.name }))}
          warehouses={editor[1].map((w) => ({ id: w.id, label: w.name }))}
          variants={editor[2].map((v) => ({ id: v.id, label: v.sku ? `${v.label} (${v.sku})` : v.label }))}
          order={{ id: po.id, supplierId: po.supplierId, warehouseId: po.warehouseId, expectedAt: po.expectedAt, note: po.note, lines: po.lines }}
        />
      ) : (
        <TableFrame>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>Produk</TableHead>
                <TableHead className="text-right">Dipesan</TableHead>
                <TableHead className="text-right">Diterima</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Harga/unit</TableHead>
                <TableHead className="text-right">Subtotal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {po.lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell card="title">
                    {l.item}
                    {l.sku && <span className="block font-mono text-xs text-muted-foreground">{l.sku}</span>}
                  </TableCell>
                  <TableCell label="Dipesan" className="text-right tabular-nums">{l.quantityOrdered}</TableCell>
                  <TableCell label="Diterima" className="text-right tabular-nums">{l.quantityReceived}</TableCell>
                  <TableCell label="Harga/unit" className="hidden text-right tabular-nums sm:table-cell">{formatRupiah(l.unitCost)}</TableCell>
                  <TableCell card="aside" className="text-right tabular-nums">{formatRupiah(l.quantityOrdered * l.unitCost)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="max-md:bg-muted/50">
                <TableCell colSpan={4} card="hidden" className="text-right font-medium max-sm:hidden">
                  Total
                </TableCell>
                <TableCell label="Total" className="text-right font-semibold tabular-nums">{formatRupiah(po.total)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableFrame>
      )}
      {po.note && !isDraft && <p className="text-sm text-muted-foreground">Catatan: {po.note}</p>}

      {receivable && (
        <ReceiveGoods
          // Remount after each receipt so the inputs reset to what is still outstanding.
          key={po.lines.map((l) => l.quantityReceived).join(",")}
          endpoint={endpoint}
          lines={po.lines
            .filter((l) => l.quantityReceived < l.quantityOrdered)
            .map((l) => ({ id: l.id, item: l.item, remaining: l.quantityOrdered - l.quantityReceived }))}
        />
      )}
    </div>
  );
}
