"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyApiError } from "@/components/forms/form-helpers";
import { ImageUpload } from "@/components/forms/image-upload";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api-client";
import { storefrontPaths } from "@/lib/storefront-paths";
import type { ProductDetail } from "@/server/modules/catalog/product.service";
import { PRODUCT_STATUS_LABEL, PRODUCT_TYPE_LABEL } from "./labels";

const digits = (v: string) => v.replace(/\D/g, "");
const amount = z.string().refine((v) => digits(v) !== "", "Wajib diisi.");

// Form-shaped values (numbers typed as text). The API applies the full
// product rules; its field errors come back onto these fields.
const formSchema = z.object({
  type: z.enum(["PHYSICAL", "SERVICE", "DIGITAL"]),
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  name: z.string().trim().min(1, "Nama produk wajib diisi."),
  slug: z.string(),
  summary: z.string(),
  description: z.string(),
  categoryId: z.string(),
  trackInventory: z.boolean(),
  seoTitle: z.string().max(70, "Maksimal 70 karakter."),
  seoDescription: z.string().max(170, "Maksimal 170 karakter."),
  variants: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string(),
        sku: z.string(),
        price: amount,
        compareAtPrice: z.string(),
        weightGrams: z.string(),
      }),
    )
    .min(1),
  attributes: z.array(z.object({ name: z.string(), value: z.string() })),
  images: z.array(z.object({ mediaId: z.string(), url: z.string(), alt: z.string().trim().min(1, "Teks alternatif wajib diisi.") })),
});
type FormValues = z.infer<typeof formSchema>;

const blankVariant = { title: "", sku: "", price: "", compareAtPrice: "", weightGrams: "" };

function toForm(p: ProductDetail | null): FormValues {
  if (!p) {
    return {
      type: "PHYSICAL",
      status: "DRAFT",
      name: "",
      slug: "",
      summary: "",
      description: "",
      categoryId: "",
      trackInventory: true,
      seoTitle: "",
      seoDescription: "",
      variants: [blankVariant],
      attributes: [],
      images: [],
    };
  }
  return {
    type: p.type,
    status: p.status,
    name: p.name,
    slug: p.slug ?? "",
    summary: p.summary ?? "",
    description: p.description ?? "",
    categoryId: p.categoryId ?? "",
    trackInventory: p.trackInventory,
    seoTitle: p.seoTitle ?? "",
    seoDescription: p.seoDescription ?? "",
    variants: p.variants.map((v) => ({
      id: v.id,
      title: v.title,
      sku: v.sku ?? "",
      price: String(v.price),
      compareAtPrice: v.compareAtPrice === null ? "" : String(v.compareAtPrice),
      weightGrams: v.weightGrams === null ? "" : String(v.weightGrams),
    })),
    attributes: p.attributes,
    images: p.images,
  };
}

const optionalInt = (v: string) => (digits(v) === "" ? null : Number(digits(v)));

function toBody(v: FormValues) {
  return {
    type: v.type,
    status: v.status,
    name: v.name,
    slug: v.slug,
    summary: v.summary,
    description: v.description,
    categoryId: v.categoryId || null,
    trackInventory: v.type !== "SERVICE" && v.trackInventory,
    seoTitle: v.seoTitle,
    seoDescription: v.seoDescription,
    variants: v.variants.map((x) => ({
      ...(x.id && { id: x.id }),
      title: v.variants.length === 1 ? x.title.trim() : x.title,
      sku: x.sku,
      price: Number(digits(x.price)),
      compareAtPrice: optionalInt(x.compareAtPrice),
      weightGrams: optionalInt(x.weightGrams),
    })),
    attributes: v.attributes.filter((a) => a.name.trim() || a.value.trim()),
    images: v.images.map(({ mediaId, alt }) => ({ mediaId, alt })),
  };
}

export function ProductForm({
  tenantId,
  tenantSlug,
  product,
  categories,
  canDelete,
}: {
  tenantId: string;
  tenantSlug: string;
  product: ProductDetail | null;
  categories: { id: string; name: string }[];
  canDelete: boolean;
}) {
  const router = useRouter();
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: toForm(product) });
  const { register, control } = form;
  const { errors, isSubmitting } = form.formState;
  const variants = useFieldArray({ control, name: "variants" });
  const attributes = useFieldArray({ control, name: "attributes" });
  const images = useFieldArray({ control, name: "images" });
  const type = useWatch({ control, name: "type" });
  const slug = useWatch({ control, name: "slug" });
  const multiVariant = variants.fields.length > 1;
  const listPath = `/t/${tenantSlug}/products`;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (product) {
        const { product: saved } = await api<{ product: ProductDetail }>(`/api/v1/tenants/${tenantId}/products/${product.id}`, {
          method: "PUT",
          body: toBody(values),
        });
        form.reset(toForm(saved));
        toast.success("Produk disimpan.");
        router.refresh();
      } else {
        const { product: created } = await api<{ product: { id: string } }>(`/api/v1/tenants/${tenantId}/products`, {
          method: "POST",
          body: toBody(values),
        });
        toast.success("Produk ditambahkan.");
        router.push(`${listPath}/${created.id}`);
      }
    } catch (error) {
      applyApiError(form, error);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <Section title="Informasi dasar">
        <FieldGroup className="grid gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="p-type">Jenis</FieldLabel>
            <NativeSelect id="p-type" {...register("type")}>
              {Object.entries(PRODUCT_TYPE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="p-status">Status</FieldLabel>
            <NativeSelect id="p-status" {...register("status")}>
              {Object.entries(PRODUCT_STATUS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
            <FieldDescription>Hanya produk berstatus Tampil yang muncul di website.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="p-category">Kategori</FieldLabel>
            <NativeSelect id="p-category" {...register("categoryId")} aria-invalid={!!errors.categoryId}>
              <option value="">Tanpa kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.categoryId]} />
          </Field>
        </FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="p-name">Nama produk</FieldLabel>
          <Input id="p-name" aria-invalid={!!errors.name} {...register("name")} />
          <FieldError errors={[errors.name]} />
        </Field>
        <Field data-invalid={!!errors.summary}>
          <FieldLabel htmlFor="p-summary">Ringkasan</FieldLabel>
          <Input id="p-summary" maxLength={300} {...register("summary")} />
          <FieldDescription>Satu kalimat yang menjelaskan produk ini.</FieldDescription>
          <FieldError errors={[errors.summary]} />
        </Field>
        <Field data-invalid={!!errors.description}>
          <FieldLabel htmlFor="p-description">Deskripsi</FieldLabel>
          <Textarea id="p-description" rows={6} {...register("description")} />
          <FieldError errors={[errors.description]} />
        </Field>
      </Section>

      <Section title="Foto produk">
        <div className="flex flex-wrap gap-4">
          {images.fields.map((img, i) => (
            <div key={img.id} className="w-40 space-y-1.5">
              <ImageUpload tenantId={tenantId} value={{ id: img.mediaId, url: img.url }} onChange={(v) => (v ? images.update(i, { ...img, mediaId: v.id, url: v.url }) : images.remove(i))} label={`Foto ${i + 1}`} />
              <Input placeholder="Teks alternatif" aria-label={`Teks alternatif foto ${i + 1}`} aria-invalid={!!errors.images?.[i]?.alt} {...register(`images.${i}.alt`)} />
              <FieldError errors={[errors.images?.[i]?.alt]} />
              <div className="flex gap-1">
                <Button type="button" size="icon-xs" variant="ghost" disabled={i === 0} onClick={() => images.move(i, i - 1)} aria-label="Geser ke kiri">
                  <ArrowUp className="-rotate-90" />
                </Button>
                <Button type="button" size="icon-xs" variant="ghost" disabled={i === images.fields.length - 1} onClick={() => images.move(i, i + 1)} aria-label="Geser ke kanan">
                  <ArrowDown className="-rotate-90" />
                </Button>
              </div>
            </div>
          ))}
          {images.fields.length < 15 && (
            <div className="w-40">
              <ImageUpload tenantId={tenantId} value={null} onChange={(v) => v && images.append({ mediaId: v.id, url: v.url, alt: form.getValues("name") })} label="Tambah foto" />
            </div>
          )}
        </div>
        <FieldDescription>Foto pertama menjadi foto utama. Teks alternatif menjelaskan isi foto untuk pembaca layar dan mesin pencari.</FieldDescription>
        <FieldError errors={[errors.images?.root ?? errors.images]} />
      </Section>

      <Section title={multiVariant ? "Varian & harga" : "Harga"}>
        <div className="space-y-3">
          {variants.fields.map((v, i) => (
            <div key={v.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_auto] sm:items-start">
              {multiVariant && (
                <Field data-invalid={!!errors.variants?.[i]?.title} className="sm:col-span-5">
                  <FieldLabel htmlFor={`v-${i}-title`}>Nama varian</FieldLabel>
                  <Input id={`v-${i}-title`} placeholder="Contoh: Ukuran L, Rasa cokelat" {...register(`variants.${i}.title`)} />
                  <FieldError errors={[errors.variants?.[i]?.title]} />
                </Field>
              )}
              <Field data-invalid={!!errors.variants?.[i]?.price}>
                <FieldLabel htmlFor={`v-${i}-price`}>Harga (Rp)</FieldLabel>
                <Input id={`v-${i}-price`} inputMode="numeric" aria-invalid={!!errors.variants?.[i]?.price} {...register(`variants.${i}.price`)} />
                <FieldError errors={[errors.variants?.[i]?.price]} />
              </Field>
              <Field>
                <FieldLabel htmlFor={`v-${i}-compare`}>Harga coret (Rp)</FieldLabel>
                <Input id={`v-${i}-compare`} inputMode="numeric" {...register(`variants.${i}.compareAtPrice`)} />
              </Field>
              <Field>
                <FieldLabel htmlFor={`v-${i}-sku`}>SKU</FieldLabel>
                <Input id={`v-${i}-sku`} {...register(`variants.${i}.sku`)} />
              </Field>
              <Field>
                <FieldLabel htmlFor={`v-${i}-weight`}>Berat (gram)</FieldLabel>
                <Input id={`v-${i}-weight`} inputMode="numeric" disabled={type !== "PHYSICAL"} {...register(`variants.${i}.weightGrams`)} />
              </Field>
              {multiVariant && (
                <Button type="button" variant="ghost" size="icon" className="sm:mt-6" onClick={() => variants.remove(i)} aria-label={`Hapus varian ${i + 1}`}>
                  <Trash2 />
                </Button>
              )}
            </div>
          ))}
        </div>
        <FieldError errors={[errors.variants?.root ?? errors.variants]} />
        {variants.fields.length < 100 && (
          <Button type="button" variant="outline" size="sm" onClick={() => variants.append(blankVariant)}>
            <Plus />
            Tambah varian
          </Button>
        )}
        {type !== "SERVICE" && (
          <Controller
            control={control}
            name="trackInventory"
            render={({ field }) => (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={field.value} onCheckedChange={(on) => field.onChange(on === true)} className="mt-0.5" />
                <span>
                  Lacak stok produk ini
                  <span className="block text-xs text-muted-foreground">Stok dikelola per gudang di menu Stok. Pembeli tidak bisa memesan melebihi stok tersedia.</span>
                </span>
              </label>
            )}
          />
        )}
        <FieldError errors={[errors.trackInventory]} />
      </Section>

      <Section title="Spesifikasi">
        <div className="space-y-2">
          {attributes.fields.map((a, i) => (
            <div key={a.id} className="flex gap-2">
              <Input placeholder="Nama (mis. Bahan)" aria-label={`Nama spesifikasi ${i + 1}`} className="max-w-48" {...register(`attributes.${i}.name`)} />
              <Input placeholder="Nilai (mis. Katun combed 30s)" aria-label={`Nilai spesifikasi ${i + 1}`} {...register(`attributes.${i}.value`)} />
              <Button type="button" variant="ghost" size="icon" onClick={() => attributes.remove(i)} aria-label={`Hapus spesifikasi ${i + 1}`}>
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
        <FieldError errors={[errors.attributes?.root ?? errors.attributes]} />
        {attributes.fields.length < 50 && (
          <Button type="button" variant="outline" size="sm" onClick={() => attributes.append({ name: "", value: "" })}>
            <Plus />
            Tambah spesifikasi
          </Button>
        )}
      </Section>

      <Section title="Pencarian (SEO)">
        <Field data-invalid={!!errors.slug}>
          <FieldLabel htmlFor="p-slug">Alamat halaman</FieldLabel>
          <Input id="p-slug" placeholder="dibuat otomatis dari nama" aria-invalid={!!errors.slug} {...register("slug")} />
          <FieldDescription>
            {storefrontPaths.product(slug || "nama-produk")}. Jika diubah, alamat lama otomatis dialihkan ke alamat baru.
          </FieldDescription>
          <FieldError errors={[errors.slug]} />
        </Field>
        <Field data-invalid={!!errors.seoTitle}>
          <FieldLabel htmlFor="p-seo-title">Judul di hasil pencarian</FieldLabel>
          <Input id="p-seo-title" maxLength={70} placeholder="Kosongkan untuk memakai nama produk" {...register("seoTitle")} />
          <FieldError errors={[errors.seoTitle]} />
        </Field>
        <Field data-invalid={!!errors.seoDescription}>
          <FieldLabel htmlFor="p-seo-desc">Deskripsi di hasil pencarian</FieldLabel>
          <Textarea id="p-seo-desc" maxLength={170} rows={2} placeholder="Kosongkan untuk memakai ringkasan" {...register("seoDescription")} />
          <FieldError errors={[errors.seoDescription]} />
        </Field>
      </Section>

      <div className="sticky bottom-0 max-md:z-30 -mx-4 flex flex-wrap justify-between gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur max-md:bottom-[calc(var(--bottom-nav-h)+var(--safe-bottom))] sm:-mx-8 sm:px-8">
        <div>{product && canDelete && <DeleteProduct tenantId={tenantId} productId={product.id} listPath={listPath} />}</div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={() => router.push(listPath)}>
            Kembali
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Menyimpan…" : product ? "Simpan perubahan" : "Simpan produk"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function DeleteProduct({ tenantId, productId, listPath }: { tenantId: string; productId: string; listPath: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await api(`/api/v1/tenants/${tenantId}/products/${productId}`, { method: "DELETE" });
      toast.success("Produk dihapus.");
      router.push(listPath);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal menghapus produk.");
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <>
      <Button type="button" variant="ghost" className="text-destructive" onClick={() => setOpen(true)}>
        <Trash2 />
        Hapus produk
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus produk ini?</AlertDialogTitle>
            <AlertDialogDescription>
              Produk hilang dari website dan daftar produk. Riwayat stok tetap tersimpan. Produk yang masih memiliki stok harus dikosongkan terlebih dahulu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy} onClick={confirm}>
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
