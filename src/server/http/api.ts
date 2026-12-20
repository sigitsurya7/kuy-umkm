import "server-only";
import { revalidateTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env } from "@/server/config/env";
import { AppError, unauthenticated } from "@/server/errors";
import { log } from "@/server/log";
import type { RequestMeta } from "@/server/modules/audit/audit.service";
import { loadSessionUser, type AuthenticatedUser } from "@/server/modules/identity/auth.service";
import { verifyAccessToken } from "@/server/modules/identity/tokens";
import { loadAdminContext, type AdminContext } from "@/server/modules/platform/admin-context";
import { resolveTenantContext, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { ACCESS_COOKIE } from "./cookies";

/**
 * REST conventions (docs/api-reference.md):
 *   success → 2xx { data: ... }
 *   failure → 4xx/5xx { error: { code, message, details? } }
 */
export function ok<T>(data: T, init?: { status?: number }) {
  return NextResponse.json({ data }, { status: init?.status ?? 200 });
}

export function errorResponse(error: AppError) {
  const res = NextResponse.json(
    { error: { code: error.code, message: error.message, details: error.details } },
    { status: error.status },
  );
  const retry = error.details?.retryAfterSeconds;
  if (typeof retry === "number") res.headers.set("Retry-After", String(retry));
  return res;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Wraps a route handler: CSRF origin check for state-changing methods and
 * centralized error mapping. Unknown errors are logged and returned as a
 * generic 500 so internals never reach the client.
 */
export async function handle(req: NextRequest, fn: () => Promise<Response>): Promise<Response> {
  try {
    if (!SAFE_METHODS.has(req.method)) assertSameOrigin(req);
    const res = await fn();
    invalidateStorefront(req, res);
    return res;
  } catch (error) {
    // Framework control flow (prerender bail-out on request data, redirect,
    // notFound) must propagate, or a route could be frozen as a static 500.
    unstable_rethrow(error);
    if (error instanceof AppError) return errorResponse(error);
    log.error("unhandled_api_error", { method: req.method, path: req.nextUrl.pathname, error });
    return errorResponse(new AppError("INTERNAL", "Terjadi kesalahan pada server. Silakan coba lagi."));
  }
}

const TENANT_API_PATH = /^\/api\/v1\/tenants\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/;

/**
 * After a successful tenant mutation, that tenant's cached storefront data
 * is expired immediately (`expire: 0`), so the next storefront request
 * renders fresh. Only that tenant's tag is touched: cache entries are keyed
 * and tagged per tenant (src/app/site/cached.ts).
 */
function invalidateStorefront(req: NextRequest, res: Response) {
  if (SAFE_METHODS.has(req.method) || res.status >= 400) return;
  const tenantId = TENANT_API_PATH.exec(req.nextUrl.pathname)?.[1];
  if (tenantId) revalidateTag(`site:${tenantId}`, { expire: 0 });
}

/**
 * Dashboard API is same-origin only. Cookies are SameSite=Lax, and this check
 * additionally rejects cross-site POST/PATCH/DELETE carrying them.
 */
function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const fetchSite = req.headers.get("sec-fetch-site");
  if (origin) {
    if (origin !== env().APP_ORIGIN) throw new AppError("CSRF_REJECTED", "Permintaan ditolak (asal tidak valid).");
    return;
  }
  // Browsers always send Origin on cross-origin unsafe requests; a missing
  // Origin with a cross-site fetch marker is rejected.
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    throw new AppError("CSRF_REJECTED", "Permintaan ditolak (asal tidak valid).");
  }
}

export async function parseJson<S extends z.ZodType>(req: NextRequest, schema: S): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new AppError("VALIDATION_FAILED", "Format permintaan tidak valid.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new AppError("VALIDATION_FAILED", "Periksa kembali data yang diisi.", {
      fields: z.flattenError(parsed.error).fieldErrors,
    });
  }
  return parsed.data;
}

export function requestMeta(req: NextRequest): RequestMeta {
  return { ipAddress: clientIp(req), userAgent: req.headers.get("user-agent") };
}

/**
 * Nginx sets X-Real-IP from the socket address (docs/deployment.md), overwriting
 * anything the client sent. Without the proxy (local dev) there is no trusted value.
 */
export function clientIp(req: NextRequest): string | null {
  return req.headers.get("x-real-ip");
}

export type ApiSession = { user: AuthenticatedUser; sessionId: string };

export async function requireApiUser(req: NextRequest): Promise<ApiSession> {
  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  if (!token) throw unauthenticated();
  const verified = await verifyAccessToken(token);
  if (!verified.ok) {
    throw new AppError("UNAUTHENTICATED", "Sesi berakhir. Silakan masuk kembali.", { reason: verified.reason });
  }
  const user = await loadSessionUser(verified.claims.userId, verified.claims.sessionId);
  if (!user) throw unauthenticated("Sesi tidak lagi berlaku. Silakan masuk kembali.");
  return { user, sessionId: verified.claims.sessionId };
}

export async function requireApiTenant(req: NextRequest, tenantId: string): Promise<{ session: ApiSession; ctx: TenantContext }> {
  const session = await requireApiUser(req);
  const ctx = await resolveTenantContext(session.user.id, { id: tenantId });
  return { session, ctx };
}

/** Platform admin API: non-admins get 404, like an unknown route. */
export async function requireApiAdmin(req: NextRequest): Promise<{ session: ApiSession; admin: AdminContext }> {
  const session = await requireApiUser(req);
  const admin = await loadAdminContext(session.user.id);
  if (!admin) throw new AppError("NOT_FOUND", "Halaman tidak ditemukan.");
  return { session, admin };
}

/** Parses URL search params; schemas use .catch() so bad params fall back to defaults. */
export function parseQuery<S extends z.ZodType>(req: NextRequest, schema: S): z.output<S> {
  return schema.parse(Object.fromEntries(req.nextUrl.searchParams));
}

const uuidSchema = z.uuid();

/**
 * Validates a resource id taken from the URL. A malformed id cannot name a
 * row, so it is reported as "not found" rather than a server error.
 */
export function routeId(value: string, entity: string): string {
  if (!uuidSchema.safeParse(value).success) throw new AppError("NOT_FOUND", `${entity} tidak ditemukan.`);
  return value;
}
