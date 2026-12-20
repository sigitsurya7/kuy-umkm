"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { path: "", label: "Stok" },
  { path: "/movements", label: "Riwayat" },
  { path: "/transfers", label: "Transfer" },
  { path: "/counts", label: "Stok opname" },
];

export function InventoryNav() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const pathname = usePathname();
  const base = `/t/${tenantSlug}/inventory`;
  return (
    <nav aria-label="Menu stok" className="-mx-1 overflow-x-auto border-b max-md:sticky max-md:top-[calc(var(--app-bar-h)+var(--safe-top))] max-md:z-30 max-md:-mx-4 max-md:bg-background/95 max-md:px-3 max-md:backdrop-blur">
      <ul className="flex gap-1 px-1">
        {TABS.map((t) => {
          const href = base + t.path;
          const active = t.path === "" ? pathname === base : pathname.startsWith(href);
          return (
            <li key={t.path}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-block border-b-2 border-transparent px-3 py-2 max-md:py-3 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground",
                  active && "border-primary font-medium text-foreground",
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
