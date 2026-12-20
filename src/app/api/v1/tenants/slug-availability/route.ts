import type { NextRequest } from "next/server";
import { handle, ok, requireApiUser } from "@/server/http/api";
import { isValidSlug } from "@/server/modules/tenancy/hostname";
import { isSlugAvailable } from "@/server/modules/tenancy/tenant.service";

export async function GET(req: NextRequest) {
  return handle(req, async () => {
    await requireApiUser(req);
    const slug = (req.nextUrl.searchParams.get("slug") ?? "").trim().toLowerCase();
    if (!isValidSlug(slug)) return ok({ slug, valid: false, available: false });
    return ok({ slug, valid: true, available: await isSlugAvailable(slug) });
  });
}
