/**
 * Grants or revokes platform admin access. Deliberately a server-side command,
 * not a UI: whoever can run it already has shell and database access, so the
 * first super admin cannot be created through the web.
 *
 *   npm run platform-admin -- grant <email> SUPER_ADMIN|SUPPORT
 *   npm run platform-admin -- revoke <email>
 *   npm run platform-admin -- list
 *
 * Every change is written to the audit log with actor type SYSTEM.
 */
import "dotenv/config";
import { disconnectDb, systemDb } from "@/server/db/clients";
import { recordAudit } from "@/server/modules/audit/audit.service";

const ROLES = ["SUPER_ADMIN", "SUPPORT"] as const;
type Role = (typeof ROLES)[number];

async function main() {
  const [command, rawEmail, rawRole] = process.argv.slice(2);
  const db = systemDb();

  if (command === "list") {
    const admins = await db.platformAdmin.findMany({ select: { role: true, createdAt: true, user: { select: { email: true, status: true } } } });
    if (admins.length === 0) console.log("Belum ada admin platform.");
    for (const a of admins) console.log(`${a.user.email}\t${a.role}\t${a.user.status}\t${a.createdAt.toISOString()}`);
    return;
  }

  const email = rawEmail?.trim().toLowerCase();
  if ((command !== "grant" && command !== "revoke") || !email) {
    throw new Error("Pakai: platform-admin grant <email> SUPER_ADMIN|SUPPORT | revoke <email> | list");
  }
  const user = await db.user.findUnique({ where: { email }, select: { id: true, status: true } });
  if (!user) throw new Error(`Tidak ada akun dengan email ${email}. Daftarkan akunnya dulu lewat halaman daftar.`);

  if (command === "grant") {
    if (!ROLES.includes(rawRole as Role)) throw new Error("Peran harus SUPER_ADMIN atau SUPPORT.");
    const role = rawRole as Role;
    if (user.status !== "ACTIVE") throw new Error("Akun ini nonaktif.");
    await db.$transaction(async (tx) => {
      await tx.platformAdmin.upsert({ where: { userId: user.id }, create: { userId: user.id, role }, update: { role } });
      await recordAudit(tx, { tenantId: null, actorType: "SYSTEM", action: "platform_admin.granted", entityType: "user", entityId: user.id, metadata: { role, via: "cli" } });
    });
    console.log(`${email} sekarang ${role}.`);
    return;
  }

  await db.$transaction(async (tx) => {
    const removed = await tx.platformAdmin.deleteMany({ where: { userId: user.id } });
    if (removed.count === 0) throw new Error(`${email} bukan admin platform.`);
    await recordAudit(tx, { tenantId: null, actorType: "SYSTEM", action: "platform_admin.revoked", entityType: "user", entityId: user.id, metadata: { via: "cli" } });
  });
  console.log(`Akses admin platform ${email} dicabut.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
