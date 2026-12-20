"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { NAV_ICONS, isNavActive, type NavItem } from "./side-nav";
import { UserMenu } from "./user-menu";

/** Up to this many destinations sit in the bottom bar; with more, the last slot opens the menu sheet. */
const BAR_SLOTS = 5;

/**
 * Phone navigation (< md): a compact top app bar and a bottom navigation bar
 * for the primary destinations, plus a "Menu" sheet with every destination
 * grouped. The item list is built on the server from the member's
 * permissions — the same list the desktop sidebar renders.
 */
export function MobileNav({
  title,
  subtitle,
  homeHref,
  items,
  primary,
  extraLinks = [],
  user,
  label,
}: {
  title: string;
  subtitle?: string;
  homeHref: string;
  items: NavItem[];
  /** hrefs to put in the bottom bar, in order (only those present in `items`). */
  primary: string[];
  /** Account-level links shown at the end of the menu sheet. */
  extraLinks?: NavItem[];
  user: { name: string; email: string };
  label: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const needsMenu = items.length > BAR_SLOTS || extraLinks.length > 0;
  const barItems = needsMenu
    ? primary.map((href) => items.find((i) => i.href === href)).filter((i): i is NavItem => !!i).slice(0, BAR_SLOTS - 1)
    : items;
  const menuActive = needsMenu && !barItems.some((i) => isNavActive(i, pathname));

  const groups = new Map<string, NavItem[]>();
  for (const item of items) {
    const key = item.group ?? "";
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  if (extraLinks.length) groups.set("Akun", extraLinks);

  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-background/95 pt-(--safe-top) backdrop-blur supports-backdrop-filter:bg-background/80 md:hidden">
        <div className="flex h-(--app-bar-h) items-center gap-3 px-4">
          <Link href={homeHref} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {subtitle && <span className="truncate text-[0.6875rem] leading-tight text-muted-foreground">{subtitle}</span>}
            <span className="truncate text-[0.9375rem] leading-tight font-semibold">{title}</span>
          </Link>
          <div className="flex size-11 items-center justify-center">
            <UserMenu name={user.name} email={user.email} />
          </div>
        </div>
      </header>

      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-(--safe-bottom) backdrop-blur supports-backdrop-filter:bg-background/85 md:hidden"
      >
        <ul className="mx-auto flex h-(--bottom-nav-h) max-w-lg items-stretch justify-around px-1">
          {barItems.map((item) => (
            <li key={item.href} className="flex min-w-0 flex-1">
              <BarLink href={item.href} label={item.label} icon={item.icon} active={isNavActive(item, pathname)} />
            </li>
          ))}
          {needsMenu && (
            <li className="flex min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={open}
                className={cn(barClass, menuActive && "text-foreground")}
              >
                <span className={cn(pillClass, menuActive && "bg-primary/12 text-primary")}>
                  <LayoutGrid className="size-5" aria-hidden />
                </span>
                <span className={cn("max-w-full truncate", menuActive && "font-medium")}>Menu</span>
              </button>
            </li>
          )}
        </ul>
      </nav>

      {needsMenu && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="gap-5">
            <DialogHeader>
              <DialogTitle>Menu</DialogTitle>
              <DialogDescription className="truncate">{title}</DialogDescription>
            </DialogHeader>
            {[...groups.entries()].map(([group, list]) => (
              <section key={group || "_"} aria-label={group || undefined}>
                {group && <h2 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{group}</h2>}
                <ul className="grid grid-cols-3 gap-2">
                  {list.map((item) => {
                    const active = isNavActive(item, pathname);
                    const Icon = NAV_ICONS[item.icon];
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border bg-card px-1.5 py-2.5 text-center text-xs leading-tight outline-none transition-colors active:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                            active && "border-primary/40 bg-primary/8 font-medium text-primary",
                          )}
                        >
                          <Icon className="size-5" aria-hidden />
                          <span className="line-clamp-2">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

const barClass =
  "flex w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-[0.6875rem] text-muted-foreground outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 active:text-foreground";
const pillClass = "flex h-8 w-14 items-center justify-center rounded-full transition-colors";

function BarLink({ href, label, icon, active }: { href: string; label: string; icon: NavItem["icon"]; active: boolean }) {
  const Icon = NAV_ICONS[icon];
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cn(barClass, active && "text-foreground")}>
      <span className={cn(pillClass, active && "bg-primary/12 text-primary")}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className={cn("max-w-full truncate", active && "font-medium")}>{label}</span>
    </Link>
  );
}
