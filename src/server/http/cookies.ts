import "server-only";
import type { NextResponse } from "next/server";
import { env } from "@/server/config/env";
import type { IssuedTokens } from "@/server/modules/identity/auth.service";
import { ACCESS_TOKEN_TTL_SECONDS } from "@/server/modules/identity/tokens";

export const ACCESS_COOKIE = "umkm_at";
export const REFRESH_COOKIE = "umkm_rt";
/** The refresh token is only ever sent to the auth endpoints. */
export const REFRESH_COOKIE_PATH = "/api/v1/auth";

export function setAuthCookies(res: NextResponse, tokens: IssuedTokens) {
  // Secure whenever the dashboard is served over HTTPS (always in production).
  const secure = env().APP_ORIGIN.startsWith("https:");
  res.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: ACCESS_TOKEN_TTL_SECONDS,
  });
  res.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    expires: tokens.refreshExpiresAt,
  });
}

export function clearAuthCookies(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, "", { path: REFRESH_COOKIE_PATH, maxAge: 0 });
}
