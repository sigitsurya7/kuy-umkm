"use client";

import { ArrowLeftRight, Boxes, Building2, ChartColumn, Contact, Globe, Home, Layers, Link2, Package, Receipt, ScrollText, Search, ShoppingCart, Store, Tags, Truck, UserCog, Users, Warehouse, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// Icons are referenced by name so the server can build the item list.
export const NAV_ICONS = {
  globe: Globe,
  search: Search,
  home: Home,
  users: Users,
  store: Store,
  package: Package,
  tags: Tags,
  contact: Contact,
  boxes: Boxes,
  warehouse: Warehouse,
  truck: Truck,
  receipt: Receipt,
  cart: ShoppingCart,
  building: Building2,
  chart: ChartColumn,
  layers: Layers,
  scroll: ScrollText,
  link: Link2,
  switch: ArrowLeftRight,
  account: UserCog,
} satisfies Record<string, LucideIcon>;

/** `group` labels the item in the mobile menu sheet; the desktop sidebar ignores it. */
export type NavItem = { href: string; label: string; icon: keyof typeof NAV_ICONS; exact?: boolean; group?: string };

export function isNavActive(item: Pick<NavItem, "href" | "exact">, pathname: string): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function SideNav({ items, label }: { items: NavItem[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="overflow-x-auto px-2 pb-2 md:px-2 md:pb-0">
      <ul className="flex gap-1 md:flex-col">
        {items.map((item) => {
          const active = isNavActive(item, pathname);
          const Icon = NAV_ICONS[item.icon];
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm text-sidebar-foreground/80 transition-colors",
                  "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
