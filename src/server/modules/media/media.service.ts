import "server-only";
import { randomUUID } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, forbidden } from "@/server/errors";
import { log } from "@/server/log";
import { can, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { storage } from "./storage";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_EDGE = 2000;
const MAX_INPUT_PIXELS = 50_000_000;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "avif", "gif"]);

export type MediaView = { id: string; url: string; width: number; height: number };

export const mediaUrl = (objectKey: string) => `/media/${objectKey}`;

/**
 * Accepts an uploaded image, decodes it (rejecting anything that is not a
 * real image of an accepted format), auto-rotates, caps the longest edge,
 * and re-encodes to WebP. Re-encoding drops EXIF/GPS metadata and any
 * payload hidden in the original file; the original bytes are never stored.
 */
export async function uploadImage(ctx: TenantContext, file: File): Promise<MediaView> {
  const allowed = ["products.create", "products.update", "business.update", "website.update"] as const;
  if (!allowed.some((p) => can(ctx, p))) throw forbidden();

  if (file.size === 0) throw new AppError("VALIDATION_FAILED", "Berkas kosong.");
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError("VALIDATION_FAILED", "Ukuran gambar maksimal 8 MB.");

  const input = Buffer.from(await file.arrayBuffer());
  let output: { data: Buffer; info: OutputInfo };
  try {
    const image = sharp(input, { failOn: "error", limitInputPixels: MAX_INPUT_PIXELS });
    const meta = await image.metadata();
    if (!meta.format || !ACCEPTED_FORMATS.has(meta.format)) throw new Error(`format ${meta.format}`);
    output = await image
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new AppError("VALIDATION_FAILED", "Berkas bukan gambar yang didukung (JPG, PNG, WebP, AVIF, GIF).");
  }

  const id = randomUUID();
  const objectKey = `t/${ctx.tenantId}/${id}.webp`;
  await storage().put(objectKey, output.data);

  try {
    const asset = await withTenant(ctx.tenantId, (tx) =>
      tx.mediaAsset.create({
        data: {
          tenantId: ctx.tenantId,
          objectKey,
          mimeType: "image/webp",
          width: output.info.width,
          height: output.info.height,
          bytes: output.info.size,
          originalFilename: file.name.slice(0, 200) || null,
          createdByUserId: ctx.userId,
        },
      }),
    );
    return { id: asset.id, url: mediaUrl(objectKey), width: asset.width, height: asset.height };
  } catch (error) {
    await storage()
      .remove(objectKey)
      .catch((e) => log.warn("media_cleanup_failed", { objectKey, error: e }));
    throw error;
  }
}

/** Throws unless every id is a media asset of this tenant (checked under RLS). */
export async function assertTenantMedia(
  tx: TenantTx,
  tenantId: string,
  ids: string[],
): Promise<void> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const found = await tx.mediaAsset.count({ where: { tenantId, id: { in: unique } } });
  if (found !== unique.length) throw new AppError("VALIDATION_FAILED", "Gambar tidak ditemukan. Unggah ulang gambar.");
}
