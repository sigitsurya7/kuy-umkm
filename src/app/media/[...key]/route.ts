import type { NextRequest } from "next/server";
import { OBJECT_KEY_PATTERN, storage } from "@/server/modules/media/storage";

/**
 * Serves stored images on every host (the proxy does not rewrite /media).
 * Keys contain random UUIDs and objects are immutable, so responses are
 * cacheable forever. Same route for both storage drivers (local disk, S3/R2),
 * so a private bucket works and stored URLs never change.
 */
export async function GET(_req: NextRequest, { params }: RouteContext<"/media/[...key]">) {
  const key = (await params).key.join("/");
  if (!OBJECT_KEY_PATTERN.test(key)) return new Response("Not Found", { status: 404 });

  const object = await storage().read(key);
  if (!object) return new Response("Not Found", { status: 404 });

  return new Response(object.stream, {
    headers: {
      "content-type": "image/webp",
      "content-length": String(object.size),
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
