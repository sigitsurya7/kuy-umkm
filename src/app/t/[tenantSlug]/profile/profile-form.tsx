"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyApiError } from "@/components/forms/form-helpers";
import { ImageUpload, type ImageValue } from "@/components/forms/image-upload";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api-client";
import { formatIndonesianPhone } from "@/lib/phone";
import { BUSINESS_CATEGORIES, INDONESIAN_TIMEZONES, SOCIAL_PLATFORMS, WEEKDAYS, type SocialPlatform } from "@/server/modules/business/categories";
import type { BusinessProfileView } from "@/server/modules/business/profile.service";

// Form-shaped values; the API re-validates everything and its field errors are
// mapped back onto these fields.
const formSchema = z.object({
  name: z.string().trim().min(1, "Nama bisnis wajib diisi."),
  tagline: z.string(),
  description: z.string(),
  category: z.string(),
  phone: z.string(),
  whatsappNumber: z.string(),
  email: z.string(),
  addressLine: z.string(),
  city: z.string(),
  province: z.string(),
  postalCode: z.string(),
  latitude: z.string(),
  longitude: z.string(),
  timezone: z.string(),
  serviceAreas: z.string(),
  socialLinks: z.record(z.string(), z.string()),
  hours: z.array(z.object({ day: z.number(), open: z.boolean(), opens: z.string(), closes: z.string() })),
  logo: z.custom<ImageValue | null>(),
  cover: z.custom<ImageValue | null>(),
});
type FormValues = z.infer<typeof formSchema>;

const phoneForInput = (v: string | null) => (v ? formatIndonesianPhone(v) : "");

function toForm(p: BusinessProfileView): FormValues {
  const byDay = new Map(p.openingHours.map((h) => [h.day, h]));
  return {
    name: p.name,
    tagline: p.tagline ?? "",
    description: p.description ?? "",
    category: p.category ?? "",
    phone: phoneForInput(p.phone),
    whatsappNumber: phoneForInput(p.whatsappNumber),
    email: p.email ?? "",
    addressLine: p.addressLine ?? "",
    city: p.city ?? "",
    province: p.province ?? "",
    postalCode: p.postalCode ?? "",
    latitude: p.latitude?.toString() ?? "",
    longitude: p.longitude?.toString() ?? "",
    timezone: p.timezone,
    serviceAreas: p.serviceAreas.join(", "),
    socialLinks: Object.fromEntries(Object.keys(SOCIAL_PLATFORMS).map((k) => [k, p.socialLinks[k as SocialPlatform] ?? ""])),
    hours: WEEKDAYS.map(([day]) => {
      const h = byDay.get(day);
      return { day, open: !!h, opens: h?.opens ?? "08:00", closes: h?.closes ?? "17:00" };
    }),
    logo: p.logo,
    cover: p.cover,
  };
}

const optionalNumber = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function toBody(v: FormValues) {
  return {
    name: v.name,
    tagline: v.tagline,
    description: v.description,
    category: v.category || null,
    phone: v.phone,
    whatsappNumber: v.whatsappNumber,
    email: v.email,
    addressLine: v.addressLine,
    city: v.city,
    province: v.province,
    postalCode: v.postalCode,
    latitude: optionalNumber(v.latitude),
    longitude: optionalNumber(v.longitude),
    timezone: v.timezone,
    serviceAreas: v.serviceAreas
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    socialLinks: v.socialLinks,
    openingHours: v.hours.filter((h) => h.open).map(({ day, opens, closes }) => ({ day, opens, closes })),
    logoMediaId: v.logo?.id ?? null,
    coverMediaId: v.cover?.id ?? null,
  };
}

export function ProfileForm({ tenantId, profile }: { tenantId: string; profile: BusinessProfileView }) {
  const router = useRouter();
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: toForm(profile) });
  const { errors, isSubmitting, isDirty } = form.formState;
  const { register, control } = form;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const { profile: saved } = await api<{ profile: BusinessProfileView }>(`/api/v1/tenants/${tenantId}/business-profile`, {
        method: "PUT",
        body: toBody(values),
      });
      form.reset(toForm(saved));
      toast.success("Profil bisnis disimpan.");
      router.refresh();
    } catch (error) {
      applyApiError(form, error);
    }
  });

  const text = (name: keyof FormValues, label: string, opts: { placeholder?: string; description?: string; type?: string; inputMode?: "tel" | "decimal" | "numeric" | "email" } = {}) => (
    <Field data-invalid={!!errors[name]}>
      <FieldLabel htmlFor={`bp-${name}`}>{label}</FieldLabel>
      <Input
        id={`bp-${name}`}
        type={opts.type ?? "text"}
        inputMode={opts.inputMode}
        placeholder={opts.placeholder}
        aria-invalid={!!errors[name]}
        {...register(name)}
      />
      {opts.description && <FieldDescription>{opts.description}</FieldDescription>}
      <FieldError errors={[errors[name]]} />
    </Field>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      <Section title="Identitas">
        <div className="flex flex-wrap gap-6">
          <div className="space-y-1.5">
            <div className="text-sm font-medium">Logo</div>
            <Controller control={control} name="logo" render={({ field }) => <ImageUpload tenantId={tenantId} value={field.value} onChange={field.onChange} label="Unggah logo" />} />
          </div>
          <div className="min-w-64 flex-1 space-y-1.5">
            <div className="text-sm font-medium">Gambar sampul</div>
            <Controller
              control={control}
              name="cover"
              render={({ field }) => <ImageUpload tenantId={tenantId} value={field.value} onChange={field.onChange} label="Unggah sampul" aspect="wide" />}
            />
          </div>
        </div>
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          {text("name", "Nama bisnis")}
          {text("tagline", "Slogan singkat", { placeholder: "Kopi susu gula aren khas Bandung" })}
        </FieldGroup>
        <Field data-invalid={!!errors.category}>
          <FieldLabel htmlFor="bp-category">Kategori bisnis</FieldLabel>
          <NativeSelect id="bp-category" {...register("category")}>
            <option value="">Pilih kategori</option>
            {Object.entries(BUSINESS_CATEGORIES).map(([code, c]) => (
              <option key={code} value={code}>
                {c.label}
              </option>
            ))}
          </NativeSelect>
          <FieldError errors={[errors.category]} />
        </Field>
        <Field data-invalid={!!errors.description}>
          <FieldLabel htmlFor="bp-description">Deskripsi bisnis</FieldLabel>
          <Textarea id="bp-description" rows={5} aria-invalid={!!errors.description} {...register("description")} />
          <FieldDescription>Jelaskan apa yang Anda jual, untuk siapa, dan apa keunggulannya. Gunakan fakta, bukan klaim berlebihan.</FieldDescription>
          <FieldError errors={[errors.description]} />
        </Field>
      </Section>

      <Section title="Kontak">
        <FieldGroup className="grid gap-4 sm:grid-cols-3">
          {text("whatsappNumber", "Nomor WhatsApp", { inputMode: "tel", placeholder: "0812-3456-7890" })}
          {text("phone", "Telepon", { inputMode: "tel" })}
          {text("email", "Email bisnis", { type: "email", inputMode: "email" })}
        </FieldGroup>
      </Section>

      <Section title="Lokasi">
        {text("addressLine", "Alamat", { placeholder: "Jl. Merdeka No. 10, RT 02/RW 05" })}
        <FieldGroup className="grid gap-4 sm:grid-cols-3">
          {text("city", "Kota/Kabupaten")}
          {text("province", "Provinsi")}
          {text("postalCode", "Kode pos", { inputMode: "numeric" })}
        </FieldGroup>
        <FieldGroup className="grid gap-4 sm:grid-cols-3">
          {text("latitude", "Lintang (opsional)", { inputMode: "decimal", placeholder: "-6.9175" })}
          {text("longitude", "Bujur (opsional)", { inputMode: "decimal", placeholder: "107.6191" })}
          <Field>
            <FieldLabel htmlFor="bp-timezone">Zona waktu</FieldLabel>
            <NativeSelect id="bp-timezone" {...register("timezone")}>
              {Object.entries(INDONESIAN_TIMEZONES).map(([tz, label]) => (
                <option key={tz} value={tz}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </FieldGroup>
        {text("serviceAreas", "Area layanan", {
          placeholder: "Bandung, Cimahi, Sumedang",
          description: "Pisahkan dengan koma. Isi hanya area yang benar-benar Anda layani.",
        })}
      </Section>

      <Section title="Jam buka">
        <FieldSet>
          <FieldLegend className="sr-only">Jam buka per hari</FieldLegend>
          <div className="divide-y rounded-lg border">
            {WEEKDAYS.map(([day, label], i) => (
              <HoursRow key={day} index={i} label={label} control={control} register={register} />
            ))}
          </div>
          <FieldDescription>Hari yang tidak dicentang ditampilkan sebagai tutup.</FieldDescription>
        </FieldSet>
      </Section>

      <Section title="Media sosial & marketplace">
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          {(Object.keys(SOCIAL_PLATFORMS) as SocialPlatform[]).map((key) => (
            <Field key={key} data-invalid={!!errors.socialLinks?.[key]}>
              <FieldLabel htmlFor={`bp-social-${key}`}>{SOCIAL_PLATFORMS[key]}</FieldLabel>
              <Input id={`bp-social-${key}`} type="url" placeholder="https://" {...register(`socialLinks.${key}`)} />
              <FieldError errors={[errors.socialLinks?.[key]]} />
            </Field>
          ))}
        </FieldGroup>
      </Section>

      <div className="sticky bottom-0 max-md:z-30 -mx-4 flex justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur max-md:bottom-[calc(var(--bottom-nav-h)+var(--safe-bottom))] sm:-mx-8 sm:px-8">
        <Button type="button" variant="ghost" disabled={!isDirty || isSubmitting} onClick={() => form.reset()}>
          Batalkan perubahan
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Menyimpan…" : "Simpan profil"}
        </Button>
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

function HoursRow({
  index,
  label,
  control,
  register,
}: {
  index: number;
  label: string;
  control: ReturnType<typeof useForm<FormValues>>["control"];
  register: ReturnType<typeof useForm<FormValues>>["register"];
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-3 py-2">
      <Controller
        control={control}
        name={`hours.${index}.open`}
        render={({ field }) => (
          <label className="flex w-28 items-center gap-2 text-sm">
            <Checkbox checked={field.value} onCheckedChange={(on) => field.onChange(on === true)} />
            {label}
          </label>
        )}
      />
      <Input type="time" aria-label={`Jam buka ${label}`} className="w-28" {...register(`hours.${index}.opens`)} />
      <span className="text-sm text-muted-foreground">–</span>
      <Input type="time" aria-label={`Jam tutup ${label}`} className="w-28" {...register(`hours.${index}.closes`)} />
    </div>
  );
}
