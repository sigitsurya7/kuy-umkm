"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { activeChild } from "./side-nav";

/**
 * Tabs between the pages of one section (Stok, Pembelian). The active tab is
 * the longest link that contains the current path. On phones the bar sticks
 * under the app bar and scrolls sideways when it does not fit.
 */
export function SubNav({ label, tabs }: { label: string; tabs: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const current = activeChild(tabs, pathname);
  return (
    <nav
      aria-label={label}
      className="-mx-1 overflow-x-auto border-b max-md:sticky max-md:top-[calc(var(--app-bar-h)+var(--safe-top))] max-md:z-30 max-md:-mx-4 max-md:bg-background/95 max-md:px-3 max-md:backdrop-blur"
    >
      <ul className="flex gap-1 px-1">
        {tabs.map((t) => {
          const active = t.href === current;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative -mb-px inline-flex items-center border-b-2 border-transparent px-3 py-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-3",
                  active && "border-primary font-semibold text-foreground",
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
