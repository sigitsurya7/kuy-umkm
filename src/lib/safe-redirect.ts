/**
 * Accepts only same-origin absolute paths ("/x/y?z"). Rejects protocol-relative
 * ("//evil.com"), backslash tricks ("/\evil.com"), schemes and control chars,
 * so `?next=` can never become an open redirect.
 */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || value.length > 2000) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  return value;
}
