"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { StickyActions } from "@/components/app/sticky-actions";
import { applyApiError } from "@/components/forms/form-helpers";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/api-client";
import { formatRupiah } from "@/lib/format";

type Option = { id: string; label: string };
type Line = { variantId: string; quantityOrdered: string; unitCost: string };
type Values = { supplierId: string; warehouseId: string; expectedAt: string; note: string; lines: Line[] };

export type PurchaseOrderDraft = {
  id: string;
  supplierId: string;
  warehouseId: string;
  expectedAt: string | null;
  note: string | null;
  lines: { variantId: string; quantityOrdered: number; unitCost: number }[];
};

const digits = (v: string) => v.replace(/\D/g, "");
const blankLine: Line = { variantId: "", quantityOrdered: "", unitCost: "" };

export function PurchaseOrderForm({
  tenantId,
  tenantSlug,
  suppliers,
  warehouses,
  variants,
  order,
  defaultWarehouseId,
}: {
  tenantId: string;
  tenantSlug: string;
  suppliers: Option[];
  warehouses: Option[];
  variants: Option[];
  order: PurchaseOrderDraft | null;
  defaultWarehouseId?: string;
}) {
  const router = useRouter();
  const form = useForm<Values>({
    defaultValues: order
      ? {
          supplierId: order.supplierId,
          warehouseId: order.warehouseId,
          expectedAt: order.expectedAt ?? "",
          note: order.note ?? "",
          lines: order.lines.map((l) => ({ variantId: l.variantId, quantityOrdered: String(l.quantityOrdered), unitCost: String(l.unitCost) })),
        }
      : { supplierId: suppliers[0]?.id ?? "", warehouseId: defaultWarehouseId ?? warehouses[0]?.id ?? "", expectedAt: "", note: "", lines: [blankLine] },
  });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const watched = useWatch({ control: form.control, name: "lines" });
  const { errors, isSubmitting } = form.formState;
  const total = watched.reduce((s, l) => s + Number(digits(l.quantityOrdered) || 0) * Number(digits(l.unitCost) || 0), 0);

  const onSubmit = form.handleSubmit(async (v) => {
    let invalid = false;
    v.lines.forEach((l, i) => {
      if (!l.variantId) {
        form.setError(`lines.${i}.variantId`, { message: "Pilih produk." });
        invalid = true;
      }
      if (!(Number(digits(l.quantityOrdered)) > 0)) {
        form.setError(`lines.${i}.quantityOrdered`, { message: "Minimal 1." });
        invalid = true;
      }
      if (digits(l.unitCost) === "") {
        form.setError(`lines.${i}.unitCost`, { message: "Wajib diisi." });
        invalid = true;
      }
    });
    if (invalid) return;
    const body = {
      supplierId: v.supplierId,
      warehouseId: v.warehouseId,
      expectedAt: v.expectedAt || null,
      note: v.note,
      lines: v.lines.map((l) => ({ variantId: l.variantId, quantityOrdered: Number(digits(l.quantityOrdered)), unitCost: Number(digits(l.unitCost)) })),
    };
    try {
      if (order) {
        await api(`/api/v1/tenants/${tenantId}/purchase-orders/${order.id}`, { method: "PUT", body });
        toast.success("Pesanan pembelian disimpan.");
        router.refresh();
      } else {
        const { purchaseOrder } = await api<{ purchaseOrder: { id: string } }>(`/api/v1/tenants/${tenantId}/purchase-orders`, { method: "POST", body });
        toast.success("Draf pesanan pembelian dibuat.");
        router.push(`/t/${tenantSlug}/purchasing/${purchaseOrder.id}`);
      }
    } catch (error) {
      applyApiError(form, error);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <FieldGroup className="grid gap-4 sm:grid-cols-3">
        <Field data-invalid={!!errors.supplierId}>
          <FieldLabel htmlFor="po-supplier">Pemasok</FieldLabel>
          <NativeSelect id="po-supplier" {...form.register("supplierId")}>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
          <FieldError errors={[errors.supplierId]} />
        </Field>
        <Field data-invalid={!!errors.warehouseId}>
          <FieldLabel htmlFor="po-warehouse">Diterima di gudang</FieldLabel>
          <NativeSelect id="po-warehouse" {...form.register("warehouseId")}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </NativeSelect>
          <FieldError errors={[errors.warehouseId]} />
        </Field>
        <Field data-invalid={!!errors.expectedAt}>
          <FieldLabel htmlFor="po-expected">Perkiraan tiba</FieldLabel>
          <Input id="po-expected" type="date" {...form.register("expectedAt")} />
          <FieldError errors={[errors.expectedAt]} />
        </Field>
      </FieldGroup>

      <div className="space-y-2">
        <div className="hidden grid-cols-[1fr_6rem_9rem_2rem] gap-2 text-xs font-medium text-muted-foreground sm:grid">
          <span>Produk</span>
          <span>Jumlah</span>
          <span>Harga beli/unit (Rp)</span>
          <span />
        </div>
        {lines.fields.map((l, i) => (
          <div key={l.id} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_6rem_9rem_2rem]">
            <div className="col-span-2 sm:col-span-1">
              <NativeSelect aria-label={`Produk baris ${i + 1}`} aria-invalid={!!errors.lines?.[i]?.variantId} {...form.register(`lines.${i}.variantId`)}>
                <option value="">Pilih produk</option>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </NativeSelect>
              <FieldError errors={[errors.lines?.[i]?.variantId]} />
            </div>
            <div>
              <Input inputMode="numeric" placeholder="Jumlah" aria-label={`Jumlah baris ${i + 1}`} aria-invalid={!!errors.lines?.[i]?.quantityOrdered} {...form.register(`lines.${i}.quantityOrdered`)} />
              <FieldError errors={[errors.lines?.[i]?.quantityOrdered]} />
            </div>
            <div>
              <Input inputMode="numeric" placeholder="Harga" aria-label={`Harga beli baris ${i + 1}`} aria-invalid={!!errors.lines?.[i]?.unitCost} {...form.register(`lines.${i}.unitCost`)} />
              <FieldError errors={[errors.lines?.[i]?.unitCost]} />
            </div>
            <Button type="button" variant="ghost" size="icon" disabled={lines.fields.length === 1} onClick={() => lines.remove(i)} aria-label={`Hapus baris ${i + 1}`}>
              <Trash2 />
            </Button>
          </div>
        ))}
        <FieldError errors={[errors.lines?.root ?? errors.lines]} />
        <div className="flex items-center justify-between">
          <Button type="button" variant="outline" size="sm" onClick={() => lines.append(blankLine)}>
            <Plus />
            Tambah produk
          </Button>
          <div className="text-sm">
            Total: <span className="font-semibold tabular-nums">{formatRupiah(total)}</span>
          </div>
        </div>
      </div>

      <Field data-invalid={!!errors.note}>
        <FieldLabel htmlFor="po-note">Catatan</FieldLabel>
        <Input id="po-note" {...form.register("note")} />
        <FieldError errors={[errors.note]} />
      </Field>

      <StickyActions className="justify-end">
        <Button type="submit" className="max-md:flex-1" disabled={isSubmitting}>
          {isSubmitting ? "Menyimpan…" : order ? "Simpan draf" : "Buat draf"}
        </Button>
      </StickyActions>
    </form>
  );
}
