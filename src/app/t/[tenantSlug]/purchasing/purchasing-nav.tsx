"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function PurchasingNav() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const pathname = usePathname();
  const base = `/t/${tenantSlug}/purchasing`;
  const tabs = [
    { href: base, label: "Pesanan pembelian", active: !pathname.startsWith(`${base}/suppliers`) },
    { href: `${base}/suppliers`, label: "Pemasok", active: pathname.startsWith(`${base}/suppliers`) },
  ];
  return (
    <nav aria-label="Menu pembelian" className="-mx-1 overflow-x-auto border-b max-md:sticky max-md:top-[calc(var(--app-bar-h)+var(--safe-top))] max-md:z-30 max-md:-mx-4 max-md:bg-background/95 max-md:px-3 max-md:backdrop-blur">
      <ul className="flex gap-1 px-1">
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={cn(
                "-mb-px inline-block border-b-2 border-transparent px-3 py-2 max-md:py-3 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground",
                t.active && "border-primary font-medium text-foreground",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
