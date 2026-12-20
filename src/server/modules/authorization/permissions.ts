/**
 * Permission registry. This file is the single source of truth for which
 * permissions exist and what each built-in role receives (docs/authorization.md).
 *
 * It contains no server-only imports so the dashboard can use the same labels
 * to hide controls — the server still enforces every check.
 */
export const PERMISSIONS = {
  "business.update": "Mengubah profil bisnis",
  "products.view": "Melihat produk",
  "products.create": "Menambah produk",
  "products.update": "Mengubah produk",
  "products.delete": "Menghapus produk",
  "customers.view": "Melihat pelanggan",
  "customers.manage": "Mengelola pelanggan",
  "orders.view": "Melihat pesanan",
  "orders.confirm": "Mengonfirmasi pesanan",
  "orders.fulfill": "Memproses pengiriman pesanan",
  "orders.cancel": "Membatalkan pesanan",
  "orders.refund": "Memproses pengembalian dana",
  "inventory.view": "Melihat stok",
  "inventory.adjust": "Menyesuaikan stok",
  "inventory.transfer": "Memindahkan stok antar gudang",
  "warehouses.manage": "Mengelola gudang",
  "purchasing.manage": "Mengelola pemasok dan pembelian",
  "website.update": "Mengubah website",
  "website.publish": "Menerbitkan website",
  "seo.manage": "Mengelola SEO",
  "domains.manage": "Mengelola domain",
  "payments.manage": "Mengelola integrasi pembayaran",
  "reports.view": "Melihat laporan",
  "members.manage": "Mengelola anggota tim",
  "audit.view": "Melihat log aktivitas",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export type TenantRole = "OWNER" | "ADMIN" | "STAFF";

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export function isPermission(value: string): value is Permission {
  return Object.prototype.hasOwnProperty.call(PERMISSIONS, value);
}

/** Permissions an ADMIN does not receive; they stay with the OWNER. */
const OWNER_ONLY: readonly Permission[] = ["domains.manage", "payments.manage"];

/** Default grants suggested when adding a STAFF member. */
export const STAFF_DEFAULT_PERMISSIONS: readonly Permission[] = [
  "products.view",
  "orders.view",
  "orders.confirm",
  "orders.fulfill",
  "inventory.view",
  "customers.view",
];

/**
 * Effective permissions for a membership.
 * OWNER: everything. ADMIN: everything except owner-only. STAFF: explicit grants,
 * filtered against the registry so stale strings in the database grant nothing.
 */
export function permissionsFor(role: TenantRole, staffGrants: readonly string[]): ReadonlySet<Permission> {
  switch (role) {
    case "OWNER":
      return new Set(ALL_PERMISSIONS);
    case "ADMIN":
      return new Set(ALL_PERMISSIONS.filter((p) => !OWNER_ONLY.includes(p)));
    case "STAFF":
      return new Set(staffGrants.filter(isPermission));
  }
}

/**
 * Who may assign which role. Only an OWNER can create or change ADMIN/OWNER
 * memberships; an ADMIN with members.manage can manage STAFF only.
 */
export function canAssignRole(actor: TenantRole, target: TenantRole): boolean {
  if (actor === "OWNER") return true;
  if (actor === "ADMIN") return target === "STAFF";
  return false;
}
