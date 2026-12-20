import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { ApiError } from "@/lib/api-client";

/**
 * Maps a failed API call onto the form: server field errors go to their fields
 * (validation is repeated server-side, so these are authoritative), a known
 * `details.field` goes to that field, anything else becomes a toast.
 */
export function applyApiError<T extends FieldValues>(form: UseFormReturn<T>, error: unknown) {
  if (!(error instanceof ApiError)) {
    toast.error("Terjadi kesalahan tak terduga. Silakan coba lagi.");
    return;
  }
  const values = form.getValues();
  let placed = false;
  for (const [name, messages] of Object.entries(error.fields ?? {})) {
    if (messages?.length && name in values) {
      form.setError(name as Path<T>, { message: messages[0] });
      placed = true;
    }
  }
  const field = error.details?.field;
  if (!placed && typeof field === "string" && field in values) {
    form.setError(field as Path<T>, { message: error.message });
    placed = true;
  }
  if (!placed) toast.error(error.message);
}
