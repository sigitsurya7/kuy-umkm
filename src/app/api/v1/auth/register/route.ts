import type { NextRequest } from "next/server";
import { clientIp, handle, ok, parseJson, requestMeta } from "@/server/http/api";
import { setAuthCookies } from "@/server/http/cookies";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { register } from "@/server/modules/identity/auth.service";
import { registerSchema } from "@/server/modules/identity/schemas";

export async function POST(req: NextRequest) {
  return handle(req, async () => {
    await enforceRateLimit(`register:ip:${clientIp(req) ?? "unknown"}`, 10, 3600);
    const input = await parseJson(req, registerSchema);
    const { user, tokens } = await register(input, requestMeta(req));
    const res = ok({ user }, { status: 201 });
    setAuthCookies(res, tokens);
    return res;
  });
}
