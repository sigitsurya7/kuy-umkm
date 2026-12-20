import type { NextRequest } from "next/server";
import { AppError } from "@/server/errors";
import { handle, ok, requireApiTenant } from "@/server/http/api";
import { enforceRateLimit } from "@/server/http/rate-limit";
import { MAX_UPLOAD_BYTES, uploadImage } from "@/server/modules/media/media.service";

/** multipart/form-data with a single "file" field. */
export async function POST(req: NextRequest, { params }: RouteContext<"/api/v1/tenants/[tenantId]/media">) {
  return handle(req, async () => {
    const { ctx } = await requireApiTenant(req, (await params).tenantId);
    // Reject oversized bodies before buffering them (multipart overhead allowance: 64 KB).
    const length = Number(req.headers.get("content-length") ?? "0");
    if (length > MAX_UPLOAD_BYTES + 64 * 1024) throw new AppError("VALIDATION_FAILED", "Ukuran gambar maksimal 8 MB.");
    await enforceRateLimit(`media:${ctx.tenantId}:${ctx.userId}`, 60, 600);

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AppError("VALIDATION_FAILED", "Format unggahan tidak valid.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("VALIDATION_FAILED", "Pilih berkas gambar.");
    return ok({ media: await uploadImage(ctx, file) }, { status: 201 });
  });
}
