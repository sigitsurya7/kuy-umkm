"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError, api } from "@/lib/api-client";

export function LlmsToggle({ tenantId, enabled }: { tenantId: string; enabled: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(enabled);
  const [busy, setBusy] = useState(false);

  async function change(next: boolean) {
    setBusy(true);
    try {
      await api(`/api/v1/tenants/${tenantId}/website/settings`, { method: "PUT", body: { llmsTxtEnabled: next } });
      setValue(next);
      toast.success(next ? "llms.txt diaktifkan." : "llms.txt dinonaktifkan.");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Terjadi kesalahan tak terduga.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox checked={value} disabled={busy} onCheckedChange={(on) => change(on === true)} />
      Sediakan llms.txt
    </label>
  );
}
