import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AppFooter } from "@/components/app/app-footer";
import { AppHeader } from "@/components/app/app-header";
import { MobileNav } from "@/components/app/mobile-nav";
import { AppShell, SIDEBAR_COOKIE, Workspace } from "@/components/app/shell";
import { ShellSkeleton } from "@/components/app/shell-skeleton";
import { SideNav, SidebarCard, SidebarToggle, type NavItem } from "@/components/app/side-nav";
import { requirePageAdmin } from "@/server/http/page-auth";

export const metadata: Metadata = {
  title: { template: "%s · Admin platform", default: "Admin platform" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };

const ITEMS: NavItem[] = [
  { href: "/admin", label: "Penggunaan", icon: "chart", exact: true },
  { href: "/admin/tenants", label: "Bisnis", icon: "building", group: "Kelola" },
  { href: "/admin/users", label: "Pengguna", icon: "users", group: "Kelola" },
  { href: "/admin/plans", label: "Paket", icon: "layers", group: "Kelola" },
  { href: "/admin/audit", label: "Log audit", icon: "scroll", group: "Keamanan" },
];
const GROUPS = ["Kelola", "Keamanan"] as const;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<ShellSkeleton sidebar />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: React.ReactNode }) {
  const [{ user, admin }, jar] = await Promise.all([requirePageAdmin(), cookies()]);
  const role = admin.role === "SUPER_ADMIN" ? "Super admin" : "Dukungan (hanya lihat)";
  return (
    <AppShell
      defaultCollapsed={jar.get(SIDEBAR_COOKIE)?.value === "collapsed"}
      header={
        <AppHeader
          homeHref="/admin"
          home={{ href: "/admin", label: "Admin platform" }}
          contextLabel="Admin platform"
          badge="Admin"
          items={ITEMS}
          searchTargets={[
            { label: "Bisnis", href: "/admin/tenants" },
            { label: "Pengguna", href: "/admin/users" },
          ]}
          searchActions={[{ label: "Kembali ke bisnis saya", href: "/dashboard", keywords: "dasbor toko" }]}
          user={{ name: user.name, email: user.email }}
          userLinks={[{ href: "/dashboard", label: "Bisnis saya", icon: "switch" }]}
        />
      }
      sidebar={
        <>
          <SidebarCard title="Admin platform" subtitle={role} />
          <SideNav label="Navigasi admin platform" items={ITEMS} groups={GROUPS} />
          <div className="px-3 pb-3">
            <SidebarToggle />
          </div>
        </>
      }
      footer={<AppFooter />}
      mobileNav={<MobileNav label="Navigasi admin platform" title="Admin platform" items={ITEMS} primary={ITEMS.map((i) => i.href)} />}
    >
      <Workspace width="wide">{children}</Workspace>
    </AppShell>
  );
}
