"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { BrandMark, Wordmark } from "./brand";
import { CommandSearch, type SearchAction } from "./command-search";
import { NotificationMenu, type NotificationItem } from "./notification-menu";
import { activeChild, isNavActive, type NavItem } from "./side-nav";
import { UserMenu, type UserMenuLink } from "./user-menu";

type Crumb = { href?: string; label: string };

/**
 * Breadcrumbs from the navigation model: home › section › sub-page ›
 * "Detail"/"Baru" for pages below them. Pages keep their own <h1>, so the
 * trail only gives orientation and a way back up.
 */
export function crumbsFor(pathname: string, items: NavItem[], home: { href: string; label: string }): Crumb[] {
  const item = items
    .filter((i) => !i.exact || pathname === i.href)
    .filter((i) => isNavActive(i, pathname))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (!item) return [{ label: home.label }];
  if (item.href === home.href) return [{ label: item.label }];
  const trail: Crumb[] = [{ href: home.href, label: home.label }, { href: item.href, label: item.label }];
  let deepest = item.href;
  const childHref = item.children && activeChild(item.children, pathname);
  const child = item.children?.find((c) => c.href === childHref);
  if (child && child.href !== item.href) {
    trail.push({ href: child.href, label: child.label });
    deepest = child.href;
  }
  if (pathname !== deepest && pathname.startsWith(`${deepest}/`)) {
    const rest = pathname.slice(deepest.length + 1).split("/");
    trail.push({ label: rest[0] === "new" ? "Baru" : "Detail" });
  }
  delete trail[trail.length - 1].href;
  return trail;
}

export function AppHeader({
  homeHref,
  home,
  items = [],
  contextLabel,
  badge,
  searchActions,
  searchTargets,
  notifications,
  user,
  userLinks,
}: {
  /** Brand link target. */
  homeHref: string;
  /** First breadcrumb (the business, the admin area…). */
  home: { href: string; label: string };
  items?: NavItem[];
  /** Phone app bar: the business or area name under the page title. */
  contextLabel: string;
  /** Small marker next to the wordmark (e.g. "Admin"). */
  badge?: string;
  searchActions?: SearchAction[];
  searchTargets?: { label: string; href: string }[];
  /** Omit to hide the notification centre (areas without actionable alerts). */
  notifications?: NotificationItem[];
  user: { name: string; email: string };
  userLinks?: UserMenuLink[];
}) {
  const pathname = usePathname();
  const crumbs = crumbsFor(pathname, items, home);
  const pageLabel = crumbs[crumbs.length - 1].label;
  const parentLabel = crumbs.length > 2 ? crumbs[crumbs.length - 2].label : contextLabel;

  return (
    <header className="sticky top-0 z-40 flex h-[calc(var(--header-h)+var(--safe-top))] shrink-0 items-center gap-2 border-b bg-background/95 pt-(--safe-top) pr-2 pl-4 backdrop-blur supports-backdrop-filter:bg-background/80 md:border-b-0 md:bg-canvas md:pr-5 md:pl-0 md:backdrop-blur-none">
      <a
        href="#konten"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Lewati ke konten
      </a>

      {/* Brand area: as wide as the sidebar beneath it (rail: the mark only). */}
      <div className="flex min-w-0 shrink-0 items-center md:w-(--nav-w) md:px-[1.1rem] md:transition-[width] md:duration-200">
        <Link href={homeHref} aria-label={`Beranda ${home.label}`} className="flex min-w-0 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-md:-m-1.5 max-md:p-1.5">
          <BrandMark className="size-8" />
          <Wordmark className="hidden md:block group-data-[sidebar=collapsed]/shell:md:hidden md:max-lg:group-data-[sidebar=expanded]/shell:hidden" />
        </Link>
        {badge && (
          <Badge variant="brand" className="ml-2 hidden lg:inline-flex group-data-[sidebar=collapsed]/shell:lg:hidden">
            {badge}
          </Badge>
        )}
      </div>

      {/* Phones: current page with its parent underneath. */}
      <div className="min-w-0 flex-1 md:hidden">
        <p className="truncate text-[0.9375rem] leading-tight font-bold">{pageLabel}</p>
        <p className="truncate text-xs leading-tight text-muted-foreground">{parentLabel}</p>
      </div>

      {/* Wider screens: breadcrumb trail. */}
      <nav aria-label="Breadcrumb" className="hidden min-w-0 flex-1 md:block">
        <ol className="flex min-w-0 items-center gap-1 text-sm">
          {crumbs.map((c, i) => (
            <li key={`${c.label}-${i}`} className={cn("flex min-w-0 items-center gap-1", i < crumbs.length - 2 && "max-lg:hidden")}>
              {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />}
              {c.href ? (
                <Link href={c.href} className="truncate rounded-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                  {c.label}
                </Link>
              ) : (
                <span aria-current="page" className="truncate font-semibold text-foreground">
                  {c.label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex shrink-0 items-center gap-1 md:gap-2">
        {(items.length > 0 || searchActions?.length) && <CommandSearch items={items} actions={searchActions} targets={searchTargets} />}
        {notifications && <NotificationMenu items={notifications} />}
        <div aria-hidden className="mx-1 hidden h-6 w-px bg-border md:block" />
        <UserMenu name={user.name} email={user.email} links={userLinks} showIdentity />
      </div>
    </header>
  );
}
