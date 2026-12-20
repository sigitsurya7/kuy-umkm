import "server-only";
import { systemDb } from "@/server/db/clients";
import { AppError } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { verifyPassword } from "./password";

/**
 * Self-service account deletion (docs/security.md → Data retention).
 *
 * The user row is deleted: email, name and password hash are gone, sessions
 * and memberships cascade. Records that only hold the user's id (audit
 * entries, order events, revisions) keep it as an opaque reference, so
 * business history stays intact without personal data.
 *
 * Refused while the user owns a business — a business must keep an owner
 * (another owner can be added in "Anggota tim", or the business deleted via
 * platform support) — and for platform admins.
 */
export async function deleteOwnAccount(userId: string, password: string, meta: RequestMeta): Promise<void> {
  const db = systemDb();
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true, platformAdmin: { select: { role: true } }, memberships: { select: { id: true, tenantId: true, role: true, tenant: { select: { slug: true } } } } },
  });
  if (!user) throw new AppError("UNAUTHENTICATED", "Sesi tidak lagi berlaku. Silakan masuk kembali.");
  if (!(await verifyPassword(user.passwordHash, password))) {
    throw new AppError("VALIDATION_FAILED", "Kata sandi salah.", { fields: { password: ["Kata sandi salah."] } });
  }
  if (user.platformAdmin) throw new AppError("CONFLICT", "Akun admin platform tidak dapat dihapus sendiri. Cabut peran admin terlebih dahulu.");

  await db.$transaction(async (tx) => {
    // Re-read inside the transaction: ownership may have changed meanwhile.
    for (const m of user.memberships.filter((x) => x.role === "OWNER")) {
      const otherOwners = await tx.tenantMember.count({ where: { tenantId: m.tenantId, role: "OWNER", userId: { not: userId } } });
      if (otherOwners === 0) {
        throw new AppError("CONFLICT", `Anda satu-satunya pemilik bisnis "${m.tenant.slug}". Tambahkan pemilik lain atau hubungi dukungan untuk menghapus bisnis tersebut.`, {
          reason: "SOLE_OWNER",
          tenant: m.tenant.slug,
        });
      }
    }
    for (const m of user.memberships) {
      await recordAudit(tx, { tenantId: m.tenantId, actorType: "USER", actorUserId: userId, action: "member.account_deleted", entityType: "member", entityId: m.id, meta });
    }
    await tx.user.delete({ where: { id: userId } });
    await recordAudit(tx, { tenantId: null, actorType: "USER", actorUserId: userId, action: "user.deleted", entityType: "user", entityId: userId, meta });
  });
}
