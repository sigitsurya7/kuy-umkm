"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm, useWatch, type Control } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api-client";
import {
  canAssignRole,
  PERMISSIONS,
  STAFF_DEFAULT_PERMISSIONS,
  type Permission,
  type TenantRole,
} from "@/server/modules/authorization/permissions";
import { emailSchema } from "@/server/modules/identity/schemas";

const ROLE_OPTIONS: { value: TenantRole; label: string; description: string }[] = [
  { value: "OWNER", label: "Pemilik", description: "Akses penuh, termasuk domain, pembayaran, dan pemilik lain." },
  { value: "ADMIN", label: "Admin", description: "Semua akses kecuali domain dan integrasi pembayaran." },
  { value: "STAFF", label: "Staf", description: "Hanya akses yang Anda pilih di bawah." },
];

const GROUP_LABEL: Record<string, string> = {
  business: "Bisnis",
  products: "Produk",
  customers: "Pelanggan",
  orders: "Pesanan",
  inventory: "Stok",
  warehouses: "Gudang",
  purchasing: "Pembelian",
  website: "Website",
  seo: "SEO",
  domains: "Domain",
  payments: "Pembayaran",
  reports: "Laporan",
  members: "Tim",
  audit: "Aktivitas",
};

const PERMISSION_GROUPS = Object.entries(
  (Object.keys(PERMISSIONS) as Permission[]).reduce<Record<string, Permission[]>>((acc, p) => {
    (acc[p.split(".")[0]] ??= []).push(p);
    return acc;
  }, {}),
);

// Client-side shape checks only; the API applies the full rules (role
// assignment, permission registry) and its errors are mapped back onto the form.
const roleSchema = z.enum(["OWNER", "ADMIN", "STAFF"]);
const addFormSchema = z.object({ email: emailSchema, role: roleSchema, permissions: z.array(z.string()) });
const editFormSchema = z.object({ email: z.string(), role: roleSchema, permissions: z.array(z.string()) });
type FormValues = z.infer<typeof editFormSchema>;

function RoleAndPermissions({
  control,
  actorRole,
  idPrefix,
}: {
  control: Control<FormValues>;
  actorRole: TenantRole;
  idPrefix: string;
}) {
  const role = useWatch({ control, name: "role" });
  const roles = ROLE_OPTIONS.filter((r) => canAssignRole(actorRole, r.value));
  return (
    <>
      <Controller
        control={control}
        name="role"
        render={({ field }) => (
          <FieldSet>
            <FieldLegend variant="label">Peran</FieldLegend>
            <div className="grid gap-2">
              {roles.map((r) => (
                <label
                  key={r.value}
                  className="flex cursor-pointer items-start gap-3 rounded-md border p-3 has-checked:border-primary has-checked:bg-primary/5"
                >
                  <input
                    type="radio"
                    name={`${idPrefix}-role`}
                    value={r.value}
                    checked={field.value === r.value}
                    onChange={() => field.onChange(r.value)}
                    className="mt-0.5 accent-primary"
                  />
                  <span>
                    <span className="block text-sm font-medium">{r.label}</span>
                    <span className="block text-xs text-muted-foreground">{r.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </FieldSet>
        )}
      />
      {role === "STAFF" && (
        <Controller
          control={control}
          name="permissions"
          render={({ field }) => {
            const selected = new Set(field.value);
            const toggle = (p: Permission, on: boolean) => {
              const next = new Set(selected);
              if (on) next.add(p);
              else next.delete(p);
              field.onChange([...next]);
            };
            return (
              <FieldSet>
                <FieldLegend variant="label">Akses staf</FieldLegend>
                <div className="max-h-72 space-y-4 overflow-y-auto rounded-md border p-3">
                  {PERMISSION_GROUPS.map(([group, perms]) => (
                    <div key={group}>
                      <div className="text-xs font-medium text-muted-foreground">{GROUP_LABEL[group] ?? group}</div>
                      <div className="mt-1.5 grid gap-1.5 sm:grid-cols-2">
                        {perms.map((p) => (
                          <label key={p} className="flex items-center gap-2 text-sm">
                            <Checkbox checked={selected.has(p)} onCheckedChange={(on) => toggle(p, on === true)} />
                            {PERMISSIONS[p]}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </FieldSet>
            );
          }}
        />
      )}
    </>
  );
}

export function AddMemberDialog({ tenantId, actorRole }: { tenantId: string; actorRole: TenantRole }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(addFormSchema),
    defaultValues: { email: "", role: "STAFF", permissions: [...STAFF_DEFAULT_PERMISSIONS] },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await api(`/api/v1/tenants/${tenantId}/members`, { method: "POST", body: values });
      toast.success("Anggota ditambahkan.");
      setOpen(false);
      form.reset();
      router.refresh();
    } catch (error) {
      applyApiError(form, error);
    }
  });

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus />
        Tambah anggota
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={onSubmit} noValidate>
            <DialogHeader>
              <DialogTitle>Tambah anggota tim</DialogTitle>
              <DialogDescription>
                Orang tersebut harus sudah memiliki akun. Undangan lewat email belum tersedia.
              </DialogDescription>
            </DialogHeader>
            <FieldGroup className="my-5">
              <Field data-invalid={!!errors.email}>
                <FieldLabel htmlFor="member-email">Email akun</FieldLabel>
                <Input id="member-email" type="email" aria-invalid={!!errors.email} {...form.register("email")} />
                <FieldError errors={[errors.email]} />
              </Field>
              <RoleAndPermissions control={form.control} actorRole={actorRole} idPrefix="add" />
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Menyimpan…" : "Tambah"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

type MemberRef = { id: string; name: string; role: TenantRole; permissions: string[] };

export function MemberActions({ tenantId, actorRole, member }: { tenantId: string; actorRole: TenantRole; member: MemberRef }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(editFormSchema),
    defaultValues: { email: "", role: member.role, permissions: member.permissions },
  });

  const save = form.handleSubmit(async ({ role, permissions }) => {
    try {
      await api(`/api/v1/tenants/${tenantId}/members/${member.id}`, { method: "PATCH", body: { role, permissions } });
      toast.success("Akses diperbarui.");
      setEditing(false);
      router.refresh();
    } catch (error) {
      applyApiError(form, error);
    }
  });

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/v1/tenants/${tenantId}/members/${member.id}`, { method: "DELETE" });
      toast.success(`${member.name} dihapus dari tim.`);
      setRemoving(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Gagal menghapus anggota.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Tindakan untuk ${member.name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              form.reset({ email: "", role: member.role, permissions: member.permissions });
              setEditing(true);
            }}
          >
            Ubah peran & akses
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setRemoving(true)}>
            Hapus dari tim
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={save} noValidate>
            <DialogHeader>
              <DialogTitle>Ubah akses {member.name}</DialogTitle>
            </DialogHeader>
            <FieldGroup className="my-5">
              <RoleAndPermissions control={form.control} actorRole={actorRole} idPrefix={member.id} />
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus {member.name} dari tim?</AlertDialogTitle>
            <AlertDialogDescription>
              Orang ini tidak akan bisa lagi mengakses bisnis Anda. Riwayat aktivitasnya tetap tersimpan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Batal</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove} disabled={busy}>
              {busy ? "Menghapus…" : "Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
