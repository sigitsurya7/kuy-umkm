import type { NextRequest } from "next/server";
import { handle, ok } from "@/server/http/api";
import { ACCESS_COOKIE, clearAuthCookies } from "@/server/http/cookies";
import { logout } from "@/server/modules/identity/auth.service";
import { verifyAccessToken } from "@/server/modules/identity/tokens";

export async function POST(req: NextRequest) {
  return handle(req, async () => {
    const token = req.cookies.get(ACCESS_COOKIE)?.value;
    if (token) {
      const verified = await verifyAccessToken(token);
      if (verified.ok) await logout(verified.claims.sessionId);
    }
    const res = ok({ loggedOut: true });
    clearAuthCookies(res);
    return res;
  });
}
