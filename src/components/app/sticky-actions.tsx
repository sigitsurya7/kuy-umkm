import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Form actions that stay reachable on phones: below md the bar sticks to the
 * bottom of the screen, just above the bottom navigation (and the home
 * indicator), full-bleed across the page padding. From md it is an ordinary
 * row in the page flow, exactly as before.
 *
 * Use it for long forms and worksheets whose submit button would otherwise be
 * far below the fold. Pages without the bottom navigation (account pages)
 * pass `offset="none"`.
 */
export function StickyActions({ children, className, offset = "nav" }: { children: ReactNode; className?: string; offset?: "nav" | "none" }) {
  return (
    <div
      data-slot="sticky-actions"
      className={cn(
        "flex flex-wrap items-center gap-2",
        "max-md:sticky max-md:z-30 max-md:-mx-4 max-md:border-t max-md:bg-background/95 max-md:px-4 max-md:py-3 max-md:backdrop-blur max-md:supports-backdrop-filter:bg-background/85",
        offset === "nav" ? "max-md:bottom-[calc(var(--bottom-nav-h)+var(--safe-bottom))]" : "max-md:bottom-0 max-md:pb-(--sheet-pad)",
        className,
      )}
    >
      {children}
    </div>
  );
}
