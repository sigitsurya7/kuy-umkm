/**
 * Verifies the configured object storage end to end: write, read back,
 * compare, delete. Run after configuring R2/S3 credentials and before
 * switching production to STORAGE_DRIVER=s3.
 *
 *   npm run storage:check
 *   npm run storage:check -- --create-bucket   (S3 only; for the local SeaweedFS/MinIO)
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@/server/config/env";
import { storage } from "@/server/modules/media/storage";

async function main() {
  const e = env();
  console.log(`Driver: ${e.STORAGE_DRIVER}${e.STORAGE_DRIVER === "s3" ? ` (bucket ${e.S3_BUCKET}, endpoint ${e.S3_ENDPOINT ?? "AWS"})` : ` (${e.STORAGE_LOCAL_DIR})`}`);

  if (process.argv.includes("--create-bucket")) {
    if (e.STORAGE_DRIVER !== "s3") throw new Error("--create-bucket hanya untuk STORAGE_DRIVER=s3.");
    const client = new S3Client({
      region: e.S3_REGION,
      endpoint: e.S3_ENDPOINT,
      forcePathStyle: e.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY },
    });
    try {
      await client.send(new CreateBucketCommand({ Bucket: e.S3_BUCKET }));
      console.log("✓ bucket dibuat");
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw error;
      console.log("✓ bucket sudah ada");
    }
  }

  const s = storage();
  await s.check();
  console.log("✓ storage dapat dijangkau");

  // A key in the real format under an all-zero tenant id, so it never collides with tenant data.
  const key = `t/00000000-0000-0000-0000-000000000000/${randomUUID()}.webp`;
  const body = Buffer.from(`storage-check ${new Date().toISOString()}`);
  await s.put(key, body);
  const read = await s.read(key);
  if (!read) throw new Error("Objek yang baru ditulis tidak bisa dibaca.");
  const back = Buffer.from(await new Response(read.stream).arrayBuffer());
  if (!back.equals(body)) throw new Error("Isi objek berbeda dari yang ditulis.");
  console.log("✓ tulis dan baca cocok");
  await s.remove(key);
  if (await s.read(key)) throw new Error("Objek masih ada setelah dihapus.");
  console.log("✓ hapus berhasil");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exitCode = 1;
});
