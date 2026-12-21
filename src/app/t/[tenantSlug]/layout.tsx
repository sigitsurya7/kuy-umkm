import type { Viewport } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AppFooter } from "@/components/app/app-footer";
import { AppHeader } from "@/components/app/app-header";
import { MobileNav } from "@/components/app/mobile-nav";
import type { NotificationItem } from "@/components/app/notification-menu";
import { AppShell, SIDEBAR_COOKIE, Workspace } from "@/components/app/shell";
import { ShellSkeleton } from "@/components/app/shell-skeleton";
import { SideNav, SidebarCard, SidebarToggle, type NavItem } from "@/components/app/side-nav";
import { formatNumber } from "@/lib/format";
import { requirePageTenant } from "@/server/http/page-auth";
import type { Permission } from "@/server/modules/authorization/permissions";
import { getAttentionSummary } from "@/server/modules/reports/dashboard.service";
import { can, type TenantContext } from "@/server/modules/tenancy/tenant-context";

// Safe-area insets are needed for the phone app bar and bottom navigation.
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function TenantLayout({ children, params }: LayoutProps<"/t/[tenantSlug]">) {
  return (
    <Suspense fallback={<ShellSkeleton sidebar />}>
      <TenantShell params={params}>{children}</TenantShell>
    </Suspense>
  );
}

const GROUPS = ["Penjualan", "Katalog", "Stok & pembelian", "Website", "Bisnis"] as const;

/** Only sections that exist and that this member may use are listed (sidebar, phone menu and search alike). */
function navItems(ctx: TenantContext): NavItem[] {
  const base = `/t/${ctx.tenantSlug}`;
  const has = (p: Permission) => can(ctx, p);
  const items: NavItem[] = [{ href: base, label: "Ringkasan", icon: "home", exact: true }];
  if (has("orders.view")) items.push({ href: `${base}/orders`, label: "Pesanan", icon: "receipt", group: "Penjualan" });
  if (has("customers.view")) items.push({ href: `${base}/customers`, label: "Pelanggan", icon: "contact", group: "Penjualan" });
  if (has("business.update")) items.push({ href: `${base}/sales`, label: "Penjualan", icon: "cart", group: "Penjualan" });
  if (has("products.view")) {
    items.push({ href: `${base}/products`, label: "Produk", icon: "package", group: "Katalog" });
    items.push({ href: `${base}/categories`, label: "Kategori", icon: "tags", group: "Katalog" });
  }
  if (has("inventory.view"))
    items.push({
      href: `${base}/inventory`,
      label: "Stok",
      icon: "boxes",
      group: "Stok & pembelian",
      children: [
        { href: `${base}/inventory`, label: "Stok saat ini" },
        { href: `${base}/inventory/movements`, label: "Riwayat" },
        { href: `${base}/inventory/transfers`, label: "Transfer" },
        { href: `${base}/inventory/counts`, label: "Stok opname" },
      ],
    });
  if (has("warehouses.manage")) items.push({ href: `${base}/warehouses`, label: "Gudang", icon: "warehouse", group: "Stok & pembelian" });
  if (has("purchasing.manage"))
    items.push({
      href: `${base}/purchasing`,
      label: "Pembelian",
      icon: "truck",
      group: "Stok & pembelian",
      children: [
        { href: `${base}/purchasing`, label: "Pesanan pembelian" },
        { href: `${base}/purchasing/suppliers`, label: "Pemasok" },
      ],
    });
  if (has("website.update")) items.push({ href: `${base}/website`, label: "Website", icon: "globe", group: "Website" });
  if (has("domains.manage")) items.push({ href: `${base}/domains`, label: "Domain", icon: "link", group: "Website" });
  if (has("seo.manage")) items.push({ href: `${base}/seo`, label: "SEO & AI", icon: "search", group: "Website" });
  if (has("business.update")) items.push({ href: `${base}/profile`, label: "Profil bisnis", icon: "store", group: "Bisnis" });
  if (has("members.manage")) items.push({ href: `${base}/members`, label: "Anggota tim", icon: "users", group: "Bisnis" });
  return items;
}

async function TenantShell({ params, children }: { params: LayoutProps<"/t/[tenantSlug]">["params"]; children: React.ReactNode }) {
  const { tenantSlug } = await params;
  const [{ user, ctx }, jar] = await Promise.all([requirePageTenant(tenantSlug), cookies()]);
  const base = `/t/${ctx.tenantSlug}`;
  const items = navItems(ctx);
  const has = (p: Permission) => can(ctx, p);

  const searchTargets = [
    has("orders.view") && { label: "Pesanan", href: `${base}/orders` },
    has("products.view") && { label: "Produk", href: `${base}/products` },
    has("customers.view") && { label: "Pelanggan", href: `${base}/customers` },
    has("inventory.view") && { label: "Stok", href: `${base}/inventory` },
  ].filter((t) => !!t);
  const searchActions = [
    has("products.create") && { label: "Tambah produk", href: `${base}/products/new`, keywords: "baru produk" },
    has("purchasing.manage") && { label: "Buat pesanan pembelian", href: `${base}/purchasing/new`, keywords: "po baru pemasok" },
    { label: "Ganti bisnis", href: "/dashboard", keywords: "pindah toko usaha" },
    { label: "Pengaturan akun", href: "/dashboard/account", keywords: "profil sandi password" },
  ].filter((a) => !!a);

  return (
    <AppShell
      defaultCollapsed={jar.get(SIDEBAR_COOKIE)?.value === "collapsed"}
      header={
        <AppHeader
          homeHref={base}
          home={{ href: base, label: ctx.tenantName }}
          contextLabel={ctx.tenantName}
          items={items}
          searchTargets={searchTargets}
          searchActions={searchActions}
          notifications={await notificationsFor(ctx)}
          user={{ name: user.name, email: user.email }}
          userLinks={[{ href: "/dashboard", label: "Ganti bisnis", icon: "switch" }]}
        />
      }
      sidebar={
        <>
          <SidebarCard title={ctx.tenantName} subtitle="Bisnis" href="/dashboard" linkLabel="Ganti bisnis" />
          <SideNav items={items} groups={GROUPS} label="Navigasi bisnis" />
          <div className="px-3 pb-3">
            <SidebarToggle />
          </div>
        </>
      }
      footer={<AppFooter />}
      mobileNav={
        <MobileNav
          label="Navigasi bisnis"
          title={ctx.tenantName}
          items={items}
          primary={[base, `${base}/orders`, `${base}/products`, `${base}/inventory`, `${base}/customers`, `${base}/website`]}
          extraLinks={[
            { href: "/dashboard", label: "Ganti bisnis", icon: "switch", exact: true },
            { href: "/dashboard/account", label: "Akun", icon: "account" },
          ]}
        />
      }
    >
      <Workspace>{children}</Workspace>
    </AppShell>
  );
}

/** Open work for the header's notification centre (undefined: the member sees neither orders nor stock). */
async function notificationsFor(ctx: TenantContext): Promise<NotificationItem[] | undefined> {
  const s = await getAttentionSummary(ctx);
  if (s.pendingOrders === null && s.lowStock === null) return undefined;
  const base = `/t/${ctx.tenantSlug}`;
  const out: NotificationItem[] = [];
  if (s.attentionOrders)
    out.push({
      id: "attention",
      tone: "danger",
      icon: "attention",
      title: `${formatNumber(s.attentionOrders)} pesanan perlu diperiksa`,
      description: "Dibayar setelah kedaluwarsa atau dibatalkan: kembalikan dana atau kirim.",
      href: `${base}/orders?attention=1`,
    });
  if (s.pendingOrders)
    out.push({
      id: "pending",
      tone: "warning",
      icon: "pending",
      title: `${formatNumber(s.pendingOrders)} pesanan menunggu konfirmasi`,
      description: "Konfirmasi atau tolak sebelum batas waktunya.",
      href: `${base}/orders?status=PENDING`,
    });
  if (s.lowStock)
    out.push({
      id: "stock",
      tone: "info",
      icon: "stock",
      title: `${formatNumber(s.lowStock)} varian stoknya menipis`,
      description: "Sisa stok tersedia 5 atau kurang.",
      href: `${base}/inventory`,
    });
  return out;
}
