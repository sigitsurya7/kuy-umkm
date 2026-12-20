import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MobileNav } from "@/components/app/mobile-nav";
import { SideNav, type NavItem } from "@/components/app/side-nav";
import { UserMenu } from "@/components/app/user-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { PLATFORM_NAME } from "@/lib/brand";
import { requirePageAdmin } from "@/server/http/page-auth";

export const metadata: Metadata = {
  title: { template: "%s · Admin platform", default: "Admin platform" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };

const ITEMS: NavItem[] = [
  { href: "/admin", label: "Penggunaan", icon: "chart", exact: true },
  { href: "/admin/tenants", label: "Bisnis", icon: "building" },
  { href: "/admin/users", label: "Pengguna", icon: "users" },
  { href: "/admin/plans", label: "Paket", icon: "layers" },
  { href: "/admin/audit", label: "Log audit", icon: "scroll" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="hidden border-b bg-neutral-900 text-neutral-100 md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0 [--sidebar-accent:var(--color-neutral-800)] [--sidebar-accent-foreground:var(--color-white)] [--sidebar-foreground:var(--color-neutral-100)]">
        <Suspense fallback={<Skeleton className="m-4 h-8 w-40" />}>
          <Sidebar />
        </Suspense>
      </aside>
      <Suspense fallback={<div className="h-[calc(var(--app-bar-h)+var(--safe-top))] border-b md:hidden" />}>
        <MobileBars />
      </Suspense>
      <main className="min-w-0 flex-1 bg-background pb-[calc(var(--bottom-nav-h)+var(--safe-bottom))] md:pb-0">
        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-8 sm:py-8">{children}</div>
      </main>
    </div>
  );
}

async function Sidebar() {
  const { user, admin } = await requirePageAdmin();
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-auto flex-col items-stretch gap-2 px-4 py-4">
        <div>
          <Link href="/dashboard" className="block text-xs text-neutral-400 hover:text-white">
            {PLATFORM_NAME}
          </Link>
          <div className="mt-1 text-sm font-semibold">Admin platform</div>
          <div className="text-xs text-neutral-400">{admin.role === "SUPER_ADMIN" ? "Super admin" : "Dukungan (hanya lihat)"}</div>
        </div>
      </div>
      <SideNav label="Navigasi admin platform" items={ITEMS} />
      <div className="mt-auto flex items-center gap-3 border-t border-neutral-800 px-4 py-3">
        <UserMenu name={user.name} email={user.email} />
        <div className="min-w-0 truncate text-xs">{user.email}</div>
      </div>
    </div>
  );
}

async function MobileBars() {
  const { user, admin } = await requirePageAdmin();
  return (
    <MobileNav
      label="Navigasi admin platform"
      title="Admin platform"
      subtitle={admin.role === "SUPER_ADMIN" ? "Super admin" : "Dukungan (hanya lihat)"}
      homeHref="/admin"
      items={ITEMS}
      primary={ITEMS.map((i) => i.href)}
      user={{ name: user.name, email: user.email }}
    />
  );
}
