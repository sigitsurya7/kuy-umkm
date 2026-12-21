"use client";

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Cookie that remembers a collapsed sidebar, read by the layouts on the server. */
export const SIDEBAR_COOKIE = "kuy_sidebar";

type ShellState = {
  /** The member chose the narrow sidebar (wide screens). */
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  /** The sidebar currently shows icons only: collapsed, or a tablet-width screen. */
  rail: boolean;
};

const ShellContext = createContext<ShellState>({ collapsed: false, setCollapsed: () => {}, rail: false });

export function useShell() {
  return useContext(ShellContext);
}

const WIDE = "(min-width: 64rem)";
function subscribe(cb: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/**
 * Application frame shared by the business dashboard, the platform admin and
 * the account pages:
 *
 *   ┌──────────────── header (full width) ────────────────┐
 *   │ sidebar │ ┌──────── workspace panel ───────────┐     │
 *   │         │ │ page                               │     │
 *   │         │ └────────────────────────────────────┘     │
 *   │         │ footer                                     │
 *
 * Desktop (≥ lg): full sidebar, collapsible to an icon rail. Tablet (md–lg):
 * icon rail. Phones (< md): no sidebar; the header becomes the compact app
 * bar and the layout adds the bottom navigation (MobileNav).
 */
export function AppShell({
  defaultCollapsed = false,
  header,
  sidebar,
  footer,
  mobileNav,
  children,
}: {
  defaultCollapsed?: boolean;
  header: ReactNode;
  sidebar?: ReactNode;
  footer?: ReactNode;
  mobileNav?: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setState] = useState(defaultCollapsed);
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => true);
  const setCollapsed = useCallback((v: boolean) => {
    setState(v);
    document.cookie = `${SIDEBAR_COOKIE}=${v ? "collapsed" : "expanded"}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  const value = useMemo(() => ({ collapsed, setCollapsed, rail: collapsed || !wide }), [collapsed, setCollapsed, wide]);

  return (
    <ShellContext.Provider value={value}>
      <TooltipProvider>
        <div
          data-sidebar={sidebar ? (collapsed ? "collapsed" : "expanded") : "none"}
          className={cn(
            "group/shell flex min-h-dvh flex-col bg-background md:bg-canvas",
            "[--sidebar-w:15.5rem] [--rail-w:4.5rem] [--header-h:var(--app-bar-h)] md:[--header-h:3.75rem]",
            // width of the sidebar column (and the header's brand area above it)
            "md:[--nav-w:var(--rail-w)] lg:data-[sidebar=expanded]:[--nav-w:var(--sidebar-w)]",
          )}
        >
          {header}
          <div className="flex flex-1">
            {sidebar && (
              <aside
                aria-label="Sidebar"
                className="sticky top-(--header-h) hidden h-[calc(100dvh-var(--header-h))] w-(--nav-w) shrink-0 flex-col transition-[width] duration-200 ease-out md:flex"
              >
                {sidebar}
              </aside>
            )}
            <div className={cn("flex min-w-0 flex-1 flex-col", sidebar ? "md:pr-3" : "md:px-3", mobileNav && "max-md:pb-[calc(var(--bottom-nav-h)+var(--safe-bottom))]")}>
              <main
                id="konten"
                className={cn(
                  "flex-1 bg-background md:rounded-2xl md:shadow-xs md:ring-1 md:ring-border",
                )}
              >
                {children}
              </main>
              {footer}
            </div>
          </div>
          {mobileNav}
        </div>
      </TooltipProvider>
    </ShellContext.Provider>
  );
}

/** Page container inside the workspace panel. */
export function Workspace({ children, width = "default" }: { children: ReactNode; width?: "default" | "wide" | "narrow" }) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 py-5 sm:px-6 md:px-8 md:py-8",
        width === "default" && "max-w-5xl",
        width === "wide" && "max-w-6xl",
        width === "narrow" && "max-w-2xl",
      )}
    >
      {children}
    </div>
  );
}
