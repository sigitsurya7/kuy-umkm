import { z } from "zod";
import { ApiError } from "@/lib/api-client";

/**
 * Browser client for the storefront API (/api/toko/*, same host as the page).
 * Buyers have no session, so unlike the dashboard client there is no refresh.
 */
const envelope = <T,>(data: z.ZodType<T>) =>
  z.union([
    z.object({ data }),
    z.object({ error: z.object({ code: z.string(), message: z.string(), details: z.record(z.string(), z.unknown()).optional() }) }),
  ]);

export async function storeApi<T>(path: string, body: unknown, data: z.ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/toko/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "NETWORK", "Tidak dapat terhubung. Periksa koneksi internet Anda.");
  }
  const parsed = envelope(data).safeParse(await res.json().catch(() => null));
  if (parsed.success && "data" in parsed.data && res.ok) return parsed.data.data;
  if (parsed.success && "error" in parsed.data) {
    const { code, message, details } = parsed.data.error;
    const fields = z.record(z.string(), z.array(z.string()).optional()).safeParse(details?.fields);
    throw new ApiError(res.status, code, message, fields.success ? fields.data : undefined, details);
  }
  throw new ApiError(res.status, "INTERNAL", "Terjadi kesalahan. Silakan coba lagi.");
}
