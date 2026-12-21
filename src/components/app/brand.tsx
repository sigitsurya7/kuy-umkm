import { PLATFORM_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * KUY! UMKM brand mark: a jade tile with a "K" and the marigold "!" spark.
 * Purely decorative; links that wrap it carry the accessible name.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path d="M10 8.5h3.6v6.1l5.2-6.1h4.3l-5.9 6.6 6.3 8.4h-4.4l-4.4-6-1.1 1.2v4.8H10z" className="fill-primary-foreground" />
      <circle cx="25.2" cy="7.2" r="3.6" className="fill-brand stroke-primary" strokeWidth="1.6" />
    </svg>
  );
}

/**
 * Wordmark. The default name splits into "KUY!" (with the marigold "!") and
 * "UMKM"; a configured NEXT_PUBLIC_PLATFORM_NAME is shown as written.
 */
export function Wordmark({ className }: { className?: string }) {
  const m = /^(.*?)(!)(\s+.*)?$/.exec(PLATFORM_NAME);
  return (
    <span className={cn("truncate text-[0.95rem] font-extrabold tracking-tight text-foreground", className)}>
      {m ? (
        <>
          {m[1]}
          <span className="text-brand-ink">{m[2]}</span>
          {m[3] && <span className="ml-1 font-semibold text-muted-foreground">{m[3].trim()}</span>}
        </>
      ) : (
        PLATFORM_NAME
      )}
    </span>
  );
}

export function Brand({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <BrandMark className="size-7" />
      {!compact && <Wordmark />}
    </span>
  );
}
