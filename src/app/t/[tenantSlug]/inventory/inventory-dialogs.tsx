"use client";

import { ArrowRightLeft, ClipboardList, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { applyApiError } from "@/components/forms/form-helpers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/api-client";

export type Option = { id: string; label: string };

const toInt = (v: string) => {
  const n = Number(v.replace(/\s/g, ""));
  return Number.isInteger(n) ? n : NaN;
};

/** Adjusts one variant's stock in one warehouse by a signed amount. */
export function AdjustStockDialog({
  tenantId,
  warehouses,
  variant,
  defaultWarehouseId,
}: {
  tenantId: string;
  warehouses: Option[];
  variant: Option;
  defaultWarehouseId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const form = useForm({ defaultValues: { warehouseId: defaultWarehouseId, direction: "in", quantity: "", reason: "" } });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    const qty = toInt(v.quantity);
    if (!(qty > 0)) {
      form.setError("quantity", { message: "Isi jumlah bilangan bulat lebih dari 0." });
      return;
    }
    try {
      await api(`/api/v1/tenants/${tenantId}/inventory/adjustments`, {
        method: "POST",
        body: { warehouseId: v.warehouseId, variantId: variant.id, quantity: v.direction === "in" ? qty : -qty, reason: v.reason },
      });
      toast.success("Stok diperbarui.");
      setOpen(false);
      form.reset();
      router.refresh();
    } catch (error) {
      applyApiError(form, error);
    }
  });

  return (
    <>
      <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={`Sesuaikan stok ${variant.label}`}>
        <SlidersHorizontal />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={onSubmit} noValidate>
            <DialogHeader>
              <DialogTitle>Sesuaikan stok</DialogTitle>
              <DialogDescription>{variant.label}</DialogDescription>
            </DialogHeader>
            <FieldGroup className="my-4 grid gap-4 sm:grid-cols-2">
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="adj-wh">Gudang</FieldLabel>
                <NativeSelect id="adj-wh" {...form.register("warehouseId")}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="adj-dir">Jenis</FieldLabel>
                <NativeSelect id="adj-dir" {...form.register("direction")}>
                  <option value="in">Tambah stok</option>
                  <option value="out">Kurangi stok</option>
                </NativeSelect>
              </Field>
              <Field data-invalid={!!errors.quantity}>
                <FieldLabel htmlFor="adj-qty">Jumlah</FieldLabel>
                <Input id="adj-qty" inputMode="numeric" aria-invalid={!!errors.quantity} {...form.register("quantity")} />
                <FieldError errors={[errors.quantity]} />
              </Field>
              <Field data-invalid={!!errors.reason} className="sm:col-span-2">
                <FieldLabel htmlFor="adj-reason">Alasan</FieldLabel>
                <Input
                  id="adj-reason"
                  placeholder="Contoh: stok awal, barang rusak, hadiah"
                  aria-invalid={!!errors.reason}
                  {...form.register("reason", { validate: (r) => r.trim() !== "" || "Alasan wajib diisi." })}
                />
                <FieldDescription>Tercatat di riwayat stok dan tidak dapat diubah.</FieldDescription>
                <FieldError errors={[errors.reason]} />
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Menyimpan…" : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

type TransferValues = { fromWarehouseId: string; toWarehouseId: string; note: string; lines: { variantId: string; quantity: string }[] };

export function TransferDialog({ tenantId, warehouses, variants }: { tenantId: string; warehouses: Option[]; variants: Option[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const form = useForm<TransferValues>({
    defaultValues: {
      fromWarehouseId: warehouses[0]?.id ?? "",
      toWarehouseId: warehouses[1]?.id ?? "",
      note: "",
      lines: [{ variantId: "", quantity: "" }],
    },
  });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const { errors, isSubmitting } = form.formState;
  const disabled = warehouses.length < 2 || variants.length === 0;

  const onSubmit = form.handleSubmit(async (v) => {
    const parsed = v.lines.map((l) => ({ variantId: l.variantId, quantity: toInt(l.quantity) }));
    let invalid = false;
    parsed.forEach((l, i) => {
      if (!l.variantId) {
        form.setError(`lines.${i}.variantId`, { message: "Pilih produk." });
        invalid = true;
      }
      if (!(l.quantity > 0)) {
        form.setError(`lines.${i}.quantity`, { message: "Minimal 1." });
        invalid = true;
      }
    });
    if (invalid) return;
    try {
      await api(`/api/v1/tenants/${tenantId}/inventory/transfers`, {
        method: "POST",
        body: { fromWarehouseId: v.fromWarehouseId, toWarehouseId: v.toWarehouseId, note: v.note, lines: parsed },
      });
      toast.success("Transfer stok dicatat.");
      setOpen(false);
      form.reset();
      router.refresh();
    } catch (error) {
      applyApiError(form, error);
    }
  });

  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={disabled} title={disabled ? "Butuh minimal 2 gudang aktif dan produk dengan stok dilacak." : undefined}>
        <ArrowRightLeft />
        Transfer stok
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <form onSubmit={onSubmit} noValidate>
            <DialogHeader>
              <DialogTitle>Transfer stok antar gudang</DialogTitle>
              <DialogDescription>Stok berkurang di gudang asal dan bertambah di gudang tujuan secara bersamaan.</DialogDescription>
            </DialogHeader>
            <FieldGroup className="my-4 grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="trf-from">Dari gudang</FieldLabel>
                <NativeSelect id="trf-from" {...form.register("fromWarehouseId")}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field data-invalid={!!errors.toWarehouseId}>
                <FieldLabel htmlFor="trf-to">Ke gudang</FieldLabel>
                <NativeSelect id="trf-to" {...form.register("toWarehouseId")}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.toWarehouseId]} />
              </Field>
              <div className="space-y-2 sm:col-span-2">
                <div className="text-sm font-medium">Produk</div>
                {lines.fields.map((l, i) => (
                  <div key={l.id} className="flex items-start gap-2">
                    <div className="flex-1">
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
                    <div className="w-24">
                      <Input inputMode="numeric" placeholder="Jumlah" aria-label={`Jumlah baris ${i + 1}`} aria-invalid={!!errors.lines?.[i]?.quantity} {...form.register(`lines.${i}.quantity`)} />
                      <FieldError errors={[errors.lines?.[i]?.quantity]} />
                    </div>
                    <Button type="button" variant="ghost" size="icon" disabled={lines.fields.length === 1} onClick={() => lines.remove(i)} aria-label={`Hapus baris ${i + 1}`}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <FieldError errors={[errors.lines?.root ?? errors.lines]} />
                <Button type="button" variant="outline" size="sm" onClick={() => lines.append({ variantId: "", quantity: "" })}>
                  <Plus />
                  Tambah produk
                </Button>
              </div>
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="trf-note">Catatan</FieldLabel>
                <Input id="trf-note" {...form.register("note")} />
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Memproses…" : "Transfer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StartCountDialog({ tenantId, tenantSlug, warehouses }: { tenantId: string; tenantSlug: string; warehouses: Option[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const form = useForm({ defaultValues: { warehouseId: warehouses[0]?.id ?? "", note: "" } });
  const { isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const { count } = await api<{ count: { id: string } }>(`/api/v1/tenants/${tenantId}/inventory/counts`, { method: "POST", body: v });
      router.push(`/t/${tenantSlug}/inventory/counts/${count.id}`);
    } catch (error) {
      applyApiError(form, error);
    }
  });

  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={warehouses.length === 0}>
        <ClipboardList />
        Mulai stok opname
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={onSubmit} noValidate>
            <DialogHeader>
              <DialogTitle>Mulai stok opname</DialogTitle>
              <DialogDescription>
                Semua produk dengan stok dilacak akan dimasukkan ke lembar hitung. Stok baru berubah setelah hasil hitung diposting.
              </DialogDescription>
            </DialogHeader>
            <FieldGroup className="my-4">
              <Field>
                <FieldLabel htmlFor="cnt-wh">Gudang</FieldLabel>
                <NativeSelect id="cnt-wh" {...form.register("warehouseId")}>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="cnt-note">Catatan</FieldLabel>
                <Input id="cnt-note" placeholder="Contoh: opname akhir bulan" {...form.register("note")} />
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Menyiapkan…" : "Mulai"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
