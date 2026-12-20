/**
 * Indonesian phone numbers normalized to international form without "+":
 * "0812-3456-7890", "+62 812 3456 7890", "62812…" → "6281234567890".
 * The same form is used for customers, the business WhatsApp number and
 * wa.me links. Returns null if the input is not a plausible Indonesian number.
 */
export function normalizeIndonesianPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/[\s().-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  if (!/^62\d{7,13}$/.test(digits)) return null;
  return digits;
}

/** "6281234567890" → "+62 812-3456-7890" for display. */
export function formatIndonesianPhone(normalized: string): string {
  const local = normalized.slice(2);
  const parts = [local.slice(0, 3), local.slice(3, 7), local.slice(7)].filter(Boolean);
  return `+62 ${parts.join("-")}`;
}
