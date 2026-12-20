import type { NextRequest } from "next/server";
import { clientIp, handle, ok, parseJson, requestMeta } from "@/server/http/api";
import { setAuthCookies } from "@/server/http/cookies";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { login } from "@/server/modules/identity/auth.service";
import { loginSchema } from "@/server/modules/identity/schemas";

export async function POST(req: NextRequest) {
  return handle(req, async () => {
    const input = await parseJson(req, loginSchema);
    // Per account (slows targeted guessing) and per source address (slows spraying).
    await enforceRateLimit(`login:email:${input.email}`, 10, 900);
    await enforceRateLimit(`login:ip:${clientIp(req) ?? "unknown"}`, 50, 900);
    const { user, tokens } = await login(input, requestMeta(req));
    const res = ok({ user });
    setAuthCookies(res, tokens);
    return res;
  });
}
