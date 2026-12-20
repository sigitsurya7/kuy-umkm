"use client";

import { ImagePlus, Loader2, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError, uploadMedia, type UploadedMedia } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif";
const MAX_BYTES = 8 * 1024 * 1024;

export type ImageValue = { id: string; url: string };

/**
 * Uploads immediately on selection; the form stores only the returned media
 * id. The server re-validates and re-encodes every file.
 */
export function ImageUpload({
  tenantId,
  value,
  onChange,
  label,
  aspect = "square",
  disabled,
}: {
  tenantId: string;
  value: ImageValue | null;
  onChange: (value: ImageValue | null) => void;
  label: string;
  aspect?: "square" | "wide";
  disabled?: boolean;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      toast.error("Ukuran gambar maksimal 8 MB.");
      return;
    }
    setBusy(true);
    try {
      const media: UploadedMedia = await uploadMedia(tenantId, file);
      onChange({ id: media.id, url: media.url });
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Gagal mengunggah gambar.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className={cn("relative overflow-hidden rounded-lg border bg-muted/40", aspect === "square" ? "aspect-square w-32" : "aspect-[3/1] w-full max-w-md")}>
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element -- tenant media is already resized WebP served from /media
        <img src={value.url} alt={label} className="size-full object-cover" />
      ) : (
        <label
          htmlFor={inputId}
          className="flex size-full cursor-pointer flex-col items-center justify-center gap-1 text-xs text-muted-foreground hover:bg-muted"
        >
          {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <ImagePlus className="size-5" aria-hidden />}
          {busy ? "Mengunggah…" : label}
        </label>
      )}
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        disabled={disabled || busy}
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      {value && !disabled && (
        <Button
          type="button"
          size="icon-xs"
          variant="secondary"
          className="absolute top-1.5 right-1.5"
          onClick={() => onChange(null)}
          aria-label={`Hapus ${label.toLowerCase()}`}
        >
          <X />
        </Button>
      )}
    </div>
  );
}
