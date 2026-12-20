// Indonesian formatting for the dashboard. Dashboard times render in WIB;
// the business's own time zone (BusinessProfile.timezone) is applied on the
// storefront, where customers see opening hours.
const dateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});
const dateOnly = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });
const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat("id-ID");

export const formatDateTime = (d: Date | string) => `${dateTime.format(new Date(d))} WIB`;

/** A calendar date stored without time ("2026-12-31"). */
export const formatDate = (isoDate: string) => dateOnly.format(new Date(`${isoDate}T00:00:00Z`));

export const formatRupiah = (amount: number) => rupiah.format(amount);

export const formatNumber = (n: number) => integer.format(n);

const decimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

/** Storage sizes in binary units (1 MB = 1024 KB). */
export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${i === 0 ? integer.format(value) : decimal.format(value)} ${units[i]}`;
}
