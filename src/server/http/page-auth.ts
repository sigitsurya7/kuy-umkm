import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { AppError } from "@/server/errors";
import { loadSessionUser, type AuthenticatedUser } from "@/server/modules/identity/auth.service";
import { verifyAccessToken } from "@/server/modules/identity/tokens";
import { loadAdminContext, type AdminContext } from "@/server/modules/platform/admin-context";
import { resolveTenantContext, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { ACCESS_COOKIE } from "./cookies";

/**
 * Data-access-layer entry points for dashboard Server Components.
 * Each reads request data, so callers must sit behind a <Suspense> boundary
 * (required by Cache Components). `cache` dedupes the work within one request.
 */

async function currentPath(): Promise<string> {
  return (await headers()).get("x-request-path") ?? "/dashboard";
}

/** Returns the signed-in user, or redirects through token refresh / login. */
export const requirePageUser = cache(async (): Promise<AuthenticatedUser> => {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  const next = encodeURIComponent(await currentPath());
  if (!token) redirect(`/api/v1/auth/refresh?next=${next}`);

  const verified = await verifyAccessToken(token);
  if (!verified.ok) redirect(`/api/v1/auth/refresh?next=${next}`);

  const user = await loadSessionUser(verified.claims.userId, verified.claims.sessionId);
  // Revoked session: refreshing would fail too, go straight to login.
  if (!user) redirect(`/login?next=${next}`);
  return user;
});

/** For pages like /login that only need to know whether someone is signed in. */
export const getOptionalPageUser = cache(async (): Promise<AuthenticatedUser | null> => {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return null;
  const verified = await verifyAccessToken(token);
  if (!verified.ok) return null;
  return loadSessionUser(verified.claims.userId, verified.claims.sessionId);
});

export type PageTenant = { user: AuthenticatedUser; ctx: TenantContext };

export const requirePageTenant = cache(async (slug: string): Promise<PageTenant> => {
  const user = await requirePageUser();
  try {
    return { user, ctx: await resolveTenantContext(user.id, { slug }) };
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    // The picker shows the suspended state for this business.
    if (error instanceof AppError && error.code === "TENANT_SUSPENDED") redirect("/dashboard");
    throw error;
  }
});

export type PageAdmin = { user: AuthenticatedUser; admin: AdminContext };

/**
 * Platform admin area. Signed-in users without a platform_admins row get the
 * same 404 as an unknown URL, so the area's existence is not advertised.
 */
export const requirePageAdmin = cache(async (): Promise<PageAdmin> => {
  const user = await requirePageUser();
  const admin = await loadAdminContext(user.id);
  if (!admin) notFound();
  return { user, admin };
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Loads a record for a detail page by URL id: a malformed id or a NOT_FOUND
 * from the service (including another tenant's id) renders the 404 page.
 */
export async function loadOr404<T>(id: string, load: (id: string) => Promise<T>): Promise<T> {
  if (!UUID.test(id)) notFound();
  try {
    return await load(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}
