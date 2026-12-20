"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { applyApiError } from "@/components/forms/form-helpers";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api-client";

/**
 * Field definitions are plain data so server pages can declare simple
 * record forms. Values are sent as typed; the API validates and normalizes
 * them (empty text → null, phone numbers → 62…), and its field errors are
 * shown on the matching inputs.
 */
export type RecordField = {
  name: string;
  label: string;
  kind?: "text" | "textarea" | "email" | "tel" | "checkbox" | "upper";
  required?: boolean;
  description?: string;
  placeholder?: string;
  /** Half-width on wider dialogs. */
  half?: boolean;
};

type Values = Record<string, string | boolean>;

export function RecordDialog({
  title,
  description,
  fields,
  initial,
  endpoint,
  method,
  trigger,
  successMessage,
}: {
  title: string;
  description?: string;
  fields: RecordField[];
  initial: Values;
  endpoint: string;
  method: "POST" | "PUT" | "PATCH";
  trigger: { label: string; icon?: "plus" | "edit"; compact?: boolean };
  successMessage: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const form = useForm<Values>({ defaultValues: initial });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await api(endpoint, { method, body: values });
      toast.success(successMessage);
      setOpen(false);
      form.reset(method === "POST" ? initial : values);
      router.refresh();
    } catch (error) {
      applyApiError(form, error);
    }
  });

  const Icon = trigger.icon === "edit" ? Pencil : Plus;
  const message = (name: string) => {
    const e = errors[name];
    return e ? [{ message: typeof e.message === "string" ? e.message : undefined }] : [];
  };

  return (
    <>
      {trigger.compact ? (
        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={trigger.label}>
          <Icon />
        </Button>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Icon />
          {trigger.label}
        </Button>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) form.reset(initial);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={onSubmit} noValidate>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              {description && <DialogDescription>{description}</DialogDescription>}
            </DialogHeader>
            <FieldGroup className="my-4 grid gap-4 sm:grid-cols-2">
              {fields.map((f) => {
                const id = `rec-${f.name}`;
                const invalid = !!errors[f.name];
                if (f.kind === "checkbox") {
                  return (
                    <Controller
                      key={f.name}
                      control={form.control}
                      name={f.name}
                      render={({ field }) => (
                        <label className="flex items-start gap-2 text-sm sm:col-span-2">
                          <Checkbox checked={field.value === true} onCheckedChange={(on) => field.onChange(on === true)} className="mt-0.5" />
                          <span>
                            {f.label}
                            {f.description && <span className="block text-xs text-muted-foreground">{f.description}</span>}
                            {invalid && <span className="block text-xs text-destructive">{String(errors[f.name]?.message ?? "")}</span>}
                          </span>
                        </label>
                      )}
                    />
                  );
                }
                const rules = f.required ? { validate: (v: string | boolean) => (typeof v === "string" && v.trim() !== "") || "Wajib diisi." } : {};
                return (
                  <Field key={f.name} data-invalid={invalid} className={f.half ? undefined : "sm:col-span-2"}>
                    <FieldLabel htmlFor={id}>{f.label}</FieldLabel>
                    {f.kind === "textarea" ? (
                      <Textarea id={id} rows={3} placeholder={f.placeholder} aria-invalid={invalid} {...form.register(f.name, rules)} />
                    ) : (
                      <Input
                        id={id}
                        type={f.kind === "email" ? "email" : f.kind === "tel" ? "tel" : "text"}
                        inputMode={f.kind === "tel" ? "tel" : undefined}
                        placeholder={f.placeholder}
                        className={f.kind === "upper" ? "uppercase" : undefined}
                        aria-invalid={invalid}
                        {...form.register(f.name, rules)}
                      />
                    )}
                    {f.description && <FieldDescription>{f.description}</FieldDescription>}
                    <FieldError errors={message(f.name)} />
                  </Field>
                );
              })}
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

export function DeleteRecordButton({
  endpoint,
  title,
  description,
  label,
  successMessage,
}: {
  endpoint: string;
  title: string;
  description: string;
  label: string;
  successMessage: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await api(endpoint, { method: "DELETE" });
      toast.success(successMessage);
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Gagal menghapus.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={label}>
        <Trash2 />
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={busy} onClick={confirm}>
              {busy ? "Menghapus…" : "Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
