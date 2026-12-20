import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/server/config/env";
import { errorResponse, handle, ok } from "@/server/http/api";
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from "@/server/http/cookies";
import { refresh, RefreshError } from "@/server/modules/identity/auth.service";
import { safeNextPath } from "@/lib/safe-redirect";

/** XHR refresh used by the dashboard client when an API call returns 401. */
export async function POST(req: NextRequest) {
  return handle(req, async () => {
    const token = req.cookies.get(REFRESH_COOKIE)?.value;
    if (!token) return errorResponse(new RefreshError("invalid"));
    try {
      const tokens = await refresh(token);
      const res = ok({ refreshed: true });
      setAuthCookies(res, tokens);
      return res;
    } catch (error) {
      if (error instanceof RefreshError && error.reason !== "race") {
        const res = errorResponse(error);
        clearAuthCookies(res);
        return res;
      }
      throw error;
    }
  });
}

/**
 * Navigation refresh: server-rendered pages redirect here when the access token
 * is missing or expired (the refresh cookie is scoped to /api/v1/auth, so pages
 * cannot read it). Rotates and sends the user back, or to the login page.
 *
 * Rotation on GET is acceptable here: it reveals nothing to a cross-site
 * initiator and `next` is restricted to same-origin paths.
 */
export async function GET(req: NextRequest) {
  const next = safeNextPath(req.nextUrl.searchParams.get("next"));
  const origin = env().APP_ORIGIN;
  const token = req.cookies.get(REFRESH_COOKIE)?.value;

  const toLogin = () => {
    const res = NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, origin), 303);
    clearAuthCookies(res);
    return res;
  };
  if (!token) return toLogin();

  try {
    const tokens = await refresh(token);
    const res = NextResponse.redirect(new URL(next, origin), 303);
    setAuthCookies(res, tokens);
    return res;
  } catch (error) {
    // Another tab just rotated: its new cookies are already in the browser.
    if (error instanceof RefreshError && error.reason === "race") {
      return NextResponse.redirect(new URL(next, origin), 303);
    }
    if (error instanceof RefreshError) return toLogin();
    throw error;
  }
}
