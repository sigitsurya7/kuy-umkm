import type { NextRequest } from "next/server";
import { z } from "zod";
import { handle, ok, parseJson, requestMeta, requireApiUser } from "@/server/http/api";
import { clearAuthCookies } from "@/server/http/cookies";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { deleteOwnAccount } from "@/server/modules/identity/account.service";

const deleteSchema = z.object({ password: z.string().min(1, "Masukkan kata sandi.").max(200) });

/** Deletes the signed-in user's account (password re-entered as confirmation). */
export async function DELETE(req: NextRequest) {
  return handle(req, async () => {
    const { user } = await requireApiUser(req);
    await enforceRateLimit(`account-delete:${user.id}`, 5, 900);
    const { password } = await parseJson(req, deleteSchema);
    await deleteOwnAccount(user.id, password, requestMeta(req));
    const res = ok({ deleted: true });
    clearAuthCookies(res);
    return res;
  });
}
