"use client";

import {
  ArrowLeftRight,
  Boxes,
  Building2,
  ChartColumn,
  ChevronDown,
  Contact,
  Globe,
  Home,
  Layers,
  Link2,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  ScrollText,
  Search,
  ShoppingCart,
  Store,
  Tags,
  Truck,
  UserCog,
  Users,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useShell } from "./shell";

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

/**
 * One navigation destination. `group` places it under a heading (sidebar and
 * phone menu); `children` are sub-pages shown as an expandable sub-menu in
 * the sidebar (the pages keep their own tabs as well).
 */
export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof NAV_ICONS;
  exact?: boolean;
  group?: string;
  children?: { href: string; label: string }[];
};

export function isNavActive(item: Pick<NavItem, "href" | "exact">, pathname: string): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Among sibling links, the longest href that contains the current path wins. */
export function activeChild(children: { href: string }[], pathname: string): string | undefined {
  return children
    .filter((c) => pathname === c.href || pathname.startsWith(`${c.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/** Items in the order of their groups; ungrouped items first. */
export function groupItems(items: NavItem[], groups: readonly string[] = []): { group?: string; items: NavItem[] }[] {
  const out: { group?: string; items: NavItem[] }[] = [];
  const loose = items.filter((i) => !i.group || !groups.includes(i.group));
  if (loose.length) out.push({ items: loose });
  for (const g of groups) {
    const inGroup = items.filter((i) => i.group === g);
    if (inGroup.length) out.push({ group: g, items: inGroup });
  }
  return out;
}

const rowBase =
  "group/nav relative flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-sidebar-foreground transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50";
const rowActive =
  "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border hover:bg-background hover:text-foreground before:absolute before:inset-y-2 before:-left-2 before:w-1 before:rounded-r-full before:bg-primary";

/**
 * Sidebar navigation. In the rail (collapsed, or tablet widths) only icons
 * are shown, each with a tooltip; sub-menus then open from their parent page.
 */
export function SideNav({ items, groups, label }: { items: NavItem[]; groups?: readonly string[]; label: string }) {
  const pathname = usePathname();
  const { rail } = useShell();
  return (
    <nav aria-label={label} className="flex-1 overflow-x-hidden overflow-y-auto px-3 pb-3">
      {groupItems(items, groups).map((section, i) => (
        <div key={section.group ?? `_${i}`} className="mt-4 first:mt-1">
          {section.group &&
            (rail ? (
              <div aria-hidden className="mx-auto mb-2 h-px w-6 bg-sidebar-border" />
            ) : (
              <p className="mb-1.5 px-2.5 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground/80 uppercase">{section.group}</p>
            ))}
          <ul className="space-y-0.5">
            {section.items.map((item) => (
              <li key={item.href}>
                <NavRow item={item} pathname={pathname} rail={rail} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function NavRow({ item, pathname, rail }: { item: NavItem; pathname: string; rail: boolean }) {
  const active = isNavActive(item, pathname);
  const Icon = NAV_ICONS[item.icon];
  const hasChildren = !!item.children?.length && !rail;
  const [open, setOpen] = useState(active);
  const expanded = hasChildren && (open || active);

  const link = (
    <Link
      href={item.href}
      aria-current={active && !hasChildren ? "page" : undefined}
      aria-label={rail ? item.label : undefined}
      className={cn(rowBase, rail && "justify-center px-0", active && rowActive, hasChildren && "pr-9")}
    >
      <Icon className={cn("size-[1.125rem] shrink-0 text-muted-foreground transition-colors group-hover/nav:text-foreground", active && "text-primary group-hover/nav:text-primary")} aria-hidden />
      {!rail && <span className="truncate">{item.label}</span>}
    </Link>
  );

  if (rail) {
    return (
      <Tooltip>
        <TooltipTrigger render={link} />
        <TooltipContent side="right" sideOffset={10}>
          {item.label}
        </TooltipContent>
      </Tooltip>
    );
  }

  if (!hasChildren) return link;

  const current = activeChild(item.children!, pathname);
  const subId = `sub-${item.href.replace(/\W+/g, "-")}`;
  return (
    <>
      <div className="relative">
        {link}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={subId}
          aria-label={`${expanded ? "Tutup" : "Buka"} sub-menu ${item.label}`}
          onClick={() => setOpen(!expanded)}
          className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronDown className={cn("size-4 transition-transform duration-200", expanded && "rotate-180")} aria-hidden />
        </button>
      </div>
      <div id={subId} hidden={!expanded}>
        <ul className="relative mt-0.5 mb-1 ml-[1.3rem] space-y-0.5 border-l border-sidebar-border pl-3">
          {item.children!.map((c) => {
            const on = c.href === current;
            return (
              <li key={c.href}>
                <Link
                  href={c.href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "relative flex h-8 items-center rounded-md px-2.5 text-[0.8125rem] text-sidebar-foreground/85 transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                    on && "font-semibold text-primary before:absolute before:top-1/2 before:-left-[calc(0.75rem+1px)] before:h-4 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-primary hover:text-primary",
                  )}
                >
                  <span className="truncate">{c.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

/** Collapse/expand control at the foot of the sidebar (wide screens only; tablets always use the rail). */
export function SidebarToggle() {
  const { collapsed, setCollapsed, rail } = useShell();
  const label = collapsed ? "Lebarkan sidebar" : "Ciutkan sidebar";
  const button = (
    <button
      type="button"
      onClick={() => setCollapsed(!collapsed)}
      aria-label={label}
      aria-pressed={collapsed}
      className={cn(
        "hidden h-9 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 lg:flex",
        rail && "justify-center px-0",
      )}
    >
      {collapsed ? <PanelLeftOpen className="size-[1.125rem]" aria-hidden /> : <PanelLeftClose className="size-[1.125rem]" aria-hidden />}
      {!rail && <span>{label}</span>}
    </button>
  );
  if (!rail) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent side="right" sideOffset={10}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Identity of the area at the top of the sidebar: the business (with a link
 * to switch) or the platform admin. In the rail only its initials tile shows.
 */
export function SidebarCard({ title, subtitle, href, linkLabel }: { title: string; subtitle: string; href?: string; linkLabel?: string }) {
  const { rail } = useShell();
  const tile = (
    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-xs font-bold text-secondary-foreground ring-1 ring-primary/15">
      {title
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join("")}
    </span>
  );
  if (rail) {
    const body = href ? (
      <Link href={href} aria-label={`${title} — ${linkLabel ?? subtitle}`} className="mx-auto flex rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {tile}
      </Link>
    ) : (
      <span className="mx-auto flex">{tile}</span>
    );
    return (
      <div className="flex px-3 pt-3 pb-1">
        <Tooltip>
          <TooltipTrigger render={body} />
          <TooltipContent side="right" sideOffset={10}>
            {title}
          </TooltipContent>
        </Tooltip>
      </div>
    );
  }
  return (
    <div className="px-3 pt-3 pb-1">
      <div className="flex items-center gap-3 rounded-xl bg-background p-2.5 shadow-xs ring-1 ring-border">
        {tile}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm leading-tight font-semibold" title={title}>
            {title}
          </p>
          {href ? (
            <Link href={href} className="mt-0.5 inline-flex items-center gap-1 rounded-sm text-xs text-muted-foreground outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50">
              <ArrowLeftRight className="size-3" aria-hidden />
              {linkLabel}
            </Link>
          ) : (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}
