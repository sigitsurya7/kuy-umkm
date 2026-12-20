import type { Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MobileNav } from "@/components/app/mobile-nav";
import { SideNav, type NavItem } from "@/components/app/side-nav";
import { UserMenu } from "@/components/app/user-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { PLATFORM_NAME } from "@/lib/brand";
import { requirePageTenant } from "@/server/http/page-auth";
import type { Permission } from "@/server/modules/authorization/permissions";
import { can, type TenantContext } from "@/server/modules/tenancy/tenant-context";

// Safe-area insets are needed for the phone app bar and bottom navigation.
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function TenantLayout({ children, params }: LayoutProps<"/t/[tenantSlug]">) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="hidden border-b bg-sidebar md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0">
        <Suspense fallback={<SidebarSkeleton />}>
          <Sidebar params={params} />
        </Suspense>
      </aside>
      <Suspense fallback={<MobileBarSkeleton />}>
        <MobileBars params={params} />
      </Suspense>
      <main className="min-w-0 flex-1 bg-background pb-[calc(var(--bottom-nav-h)+var(--safe-bottom))] md:pb-0">
        <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-8 sm:py-8">{children}</div>
      </main>
    </div>
  );
}

const GROUPS = ["Utama", "Penjualan", "Katalog", "Stok & pembelian", "Website", "Bisnis"] as const;

/** Only sections that exist and that this member may use are listed (desktop and phone alike). */
function navItems(ctx: TenantContext): NavItem[] {
  const base = `/t/${ctx.tenantSlug}`;
  const has = (p: Permission) => can(ctx, p);
  const items: NavItem[] = [{ href: base, label: "Ringkasan", icon: "home", exact: true, group: "Utama" }];
  if (has("business.update")) items.push({ href: `${base}/profile`, label: "Profil bisnis", icon: "store", group: "Bisnis" });
  if (has("products.view")) {
    items.push({ href: `${base}/products`, label: "Produk", icon: "package", group: "Katalog" });
    items.push({ href: `${base}/categories`, label: "Kategori", icon: "tags", group: "Katalog" });
  }
  if (has("orders.view")) items.push({ href: `${base}/orders`, label: "Pesanan", icon: "receipt", group: "Penjualan" });
  if (has("customers.view")) items.push({ href: `${base}/customers`, label: "Pelanggan", icon: "contact", group: "Penjualan" });
  if (has("inventory.view")) items.push({ href: `${base}/inventory`, label: "Stok", icon: "boxes", group: "Stok & pembelian" });
  if (has("warehouses.manage")) items.push({ href: `${base}/warehouses`, label: "Gudang", icon: "warehouse", group: "Stok & pembelian" });
  if (has("purchasing.manage")) items.push({ href: `${base}/purchasing`, label: "Pembelian", icon: "truck", group: "Stok & pembelian" });
  if (has("business.update")) items.push({ href: `${base}/sales`, label: "Penjualan", icon: "cart", group: "Penjualan" });
  if (has("website.update")) items.push({ href: `${base}/website`, label: "Website", icon: "globe", group: "Website" });
  if (has("domains.manage")) items.push({ href: `${base}/domains`, label: "Domain", icon: "link", group: "Website" });
  if (has("seo.manage")) items.push({ href: `${base}/seo`, label: "SEO & AI", icon: "search", group: "Website" });
  if (has("members.manage")) items.push({ href: `${base}/members`, label: "Anggota tim", icon: "users", group: "Bisnis" });
  return items;
}

async function Sidebar({ params }: { params: LayoutProps<"/t/[tenantSlug]">["params"] }) {
  const { tenantSlug } = await params;
  const { user, ctx } = await requirePageTenant(tenantSlug);
  const items = navItems(ctx);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-auto flex-col items-stretch gap-2 px-4 py-4">
        <div className="min-w-0">
          <Link href="/dashboard" className="block text-xs text-muted-foreground hover:text-foreground">
            {PLATFORM_NAME}
          </Link>
          <div className="mt-1 truncate text-sm font-semibold" title={ctx.tenantName}>
            {ctx.tenantName}
          </div>
        </div>
      </div>
      <SideNav items={items} label="Navigasi bisnis" />
      <div className="mt-auto flex items-center gap-3 border-t px-4 py-3">
        <UserMenu name={user.name} email={user.email} />
        <div className="min-w-0 text-xs">
          <div className="truncate font-medium">{user.name}</div>
          <Link href="/dashboard" className="text-muted-foreground hover:text-foreground">
            Ganti bisnis
          </Link>
        </div>
      </div>
    </div>
  );
}

async function MobileBars({ params }: { params: LayoutProps<"/t/[tenantSlug]">["params"] }) {
  const { tenantSlug } = await params;
  const { user, ctx } = await requirePageTenant(tenantSlug);
  const base = `/t/${ctx.tenantSlug}`;
  const items = navItems(ctx);
  // Menu sheet order: by task group rather than the sidebar's order.
  const grouped = GROUPS.flatMap((g) => items.filter((i) => i.group === g));
  return (
    <MobileNav
      label="Navigasi bisnis"
      title={ctx.tenantName}
      subtitle={PLATFORM_NAME}
      homeHref={base}
      items={grouped}
      primary={[base, `${base}/orders`, `${base}/products`, `${base}/inventory`, `${base}/customers`, `${base}/website`]}
      extraLinks={[
        { href: "/dashboard", label: "Ganti bisnis", icon: "switch", exact: true },
        { href: "/dashboard/account", label: "Akun", icon: "account" },
      ]}
      user={{ name: user.name, email: user.email }}
    />
  );
}

function SidebarSkeleton() {
  return (
    <div className="space-y-3 p-4">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
    </div>
  );
}

function MobileBarSkeleton() {
  return (
    <div className="sticky top-0 z-40 flex h-[calc(var(--app-bar-h)+var(--safe-top))] items-center border-b bg-background px-4 pt-(--safe-top) md:hidden">
      <Skeleton className="h-4 w-36" />
    </div>
  );
}
