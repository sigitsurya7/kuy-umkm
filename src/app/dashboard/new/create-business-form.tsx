"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { applyApiError } from "@/components/forms/form-helpers";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { slugify } from "@/server/modules/tenancy/hostname";
import { createTenantSchema } from "@/server/modules/tenancy/schemas";

type Values = z.input<typeof createTenantSchema>;
type Availability = { slug: string; valid: boolean; available: boolean };

export function CreateBusinessForm({ rootDomain }: { rootDomain: string }) {
  const router = useRouter();
  const form = useForm<Values>({
    resolver: zodResolver(createTenantSchema),
    defaultValues: { businessName: "", slug: "" },
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;
  const slug = useWatch({ control: form.control, name: "slug" });
  const [availability, setAvailability] = useState<Availability | null>(null);

  // Suggest an address from the name until the user edits the address themselves.
  const businessName = useWatch({ control: form.control, name: "businessName" });
  useEffect(() => {
    if (!dirtyFields.slug) form.setValue("slug", slugify(businessName));
  }, [businessName, dirtyFields.slug, form]);

  // Debounced availability check; the server re-checks on submit regardless.
  useEffect(() => {
    if (!slug || slug.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/v1/tenants/slug-availability?slug=${encodeURIComponent(slug)}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((body: { data: Availability } | null) => body && setAvailability(body.data))
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [slug]);

  const current = availability?.slug === slug ? availability : null;
  const slugTaken = current?.valid && !current.available;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const { tenant } = await api<{ tenant: { slug: string } }>("/api/v1/tenants", { method: "POST", body: values });
      router.replace(`/t/${tenant.slug}`);
      router.refresh();
    } catch (error) {
      applyApiError(form, error);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <Field data-invalid={!!errors.businessName}>
          <FieldLabel htmlFor="businessName">Nama bisnis</FieldLabel>
          <Input
            id="businessName"
            placeholder="Contoh: Toko Bunga Melati"
            aria-invalid={!!errors.businessName}
            {...form.register("businessName")}
          />
          <FieldError errors={[errors.businessName]} />
        </Field>
        <Field data-invalid={!!errors.slug || slugTaken}>
          <FieldLabel htmlFor="slug">Alamat toko</FieldLabel>
          <div className="flex items-center rounded-md border border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            <Input
              id="slug"
              className="border-0 shadow-none focus-visible:ring-0"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!errors.slug || slugTaken}
              aria-describedby="slug-help"
              {...form.register("slug", { setValueAs: (v: string) => v.toLowerCase() })}
            />
            <span className="shrink-0 pr-3 text-sm text-muted-foreground">.{rootDomain}</span>
          </div>
          {errors.slug ? (
            <FieldError errors={[errors.slug]} />
          ) : slugTaken ? (
            <FieldError>Alamat ini sudah dipakai.</FieldError>
          ) : (
            <FieldDescription id="slug-help">
              {current?.available ? "Alamat tersedia. " : ""}Huruf kecil, angka, dan tanda hubung. Domain sendiri dapat ditambahkan nanti.
            </FieldDescription>
          )}
        </Field>
        <div>
          <Button type="submit" size="lg" disabled={isSubmitting || slugTaken}>
            {isSubmitting ? "Membuat…" : "Buat bisnis"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
