import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";
import { AppError, conflict } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { burnPasswordCheck, hashPassword, verifyPassword } from "./password";
import type { LoginInput, RegisterInput } from "./schemas";
import {
  generateRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  signAccessToken,
} from "./tokens";

/**
 * Identity is platform-level (a user can belong to many tenants), so this
 * module uses the system connection. It never touches tenant-owned data.
 */

export type IssuedTokens = {
  accessToken: string;
  refreshToken: string;
  /** When the refresh cookie should expire. */
  refreshExpiresAt: Date;
};

export type AuthenticatedUser = { id: string; email: string; name: string };

/** Reuse of a just-rotated token within this window is treated as a client race, not theft. */
const ROTATION_GRACE_MS = 15_000;

const INVALID_CREDENTIALS = "Email atau kata sandi salah.";

export async function register(input: RegisterInput, meta: RequestMeta): Promise<{ user: AuthenticatedUser; tokens: IssuedTokens }> {
  const db = systemDb();
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await db.user.create({
      data: { email: input.email, name: input.name, passwordHash },
      select: { id: true, email: true, name: true },
    });
    const tokens = await openSession(user.id, meta);
    await recordAudit(db, { tenantId: null, actorType: "USER", actorUserId: user.id, action: "auth.register", meta });
    return { user, tokens };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw conflict("Email ini sudah terdaftar. Silakan masuk.", { field: "email" });
    }
    throw error;
  }
}

export async function login(input: LoginInput, meta: RequestMeta): Promise<{ user: AuthenticatedUser; tokens: IssuedTokens }> {
  const db = systemDb();
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (!user) {
    await burnPasswordCheck(input.password);
    throw new AppError("UNAUTHENTICATED", INVALID_CREDENTIALS);
  }
  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    await recordAudit(db, { tenantId: null, actorType: "USER", actorUserId: user.id, action: "auth.login_failed", meta });
    throw new AppError("UNAUTHENTICATED", INVALID_CREDENTIALS);
  }
  if (user.status !== "ACTIVE") {
    throw new AppError("FORBIDDEN", "Akun ini dinonaktifkan. Hubungi dukungan platform.");
  }
  const tokens = await openSession(user.id, meta);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await recordAudit(db, { tenantId: null, actorType: "USER", actorUserId: user.id, action: "auth.login", meta });
  return { user: { id: user.id, email: user.email, name: user.name }, tokens };
}

async function openSession(userId: string, meta: RequestMeta, now = new Date()): Promise<IssuedTokens> {
  const db = systemDb();
  const session = await db.authSession.create({
    data: {
      userId,
      expiresAt: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000),
      userAgent: meta.userAgent?.slice(0, 500) ?? null,
      ipAddress: meta.ipAddress ?? null,
    },
  });
  return issueTokens(db, { userId, sessionId: session.id, sessionExpiresAt: session.expiresAt }, now);
}

async function issueTokens(
  db: Pick<Prisma.TransactionClient, "refreshToken">,
  s: { userId: string; sessionId: string; sessionExpiresAt: Date },
  now: Date,
): Promise<IssuedTokens> {
  const refresh = generateRefreshToken();
  const refreshExpiresAt = new Date(
    Math.min(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000, s.sessionExpiresAt.getTime()),
  );
  await db.refreshToken.create({
    data: { sessionId: s.sessionId, tokenHash: refresh.hash, expiresAt: refreshExpiresAt },
  });
  const accessToken = await signAccessToken({ userId: s.userId, sessionId: s.sessionId }, now);
  return { accessToken, refreshToken: refresh.token, refreshExpiresAt };
}

export type RefreshFailure = "invalid" | "race" | "reused";

export class RefreshError extends AppError {
  constructor(readonly reason: RefreshFailure) {
    super("UNAUTHENTICATED", "Sesi berakhir. Silakan masuk kembali.", { reason });
  }
}

/**
 * Rotates a refresh token. The token is claimed with a conditional UPDATE so
 * that exactly one concurrent caller wins. Presenting an already-used token
 * outside the grace window revokes the whole session (token theft signal).
 */
export async function refresh(presentedToken: string, now = new Date()): Promise<IssuedTokens> {
  const db = systemDb();
  const tokenHash = hashRefreshToken(presentedToken);

  const outcome = await db.$transaction(async (tx) => {
    const claimed = await tx.refreshToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });

    const token = await tx.refreshToken.findUnique({
      where: { tokenHash },
      include: { session: { include: { user: { select: { status: true } } } } },
    });
    if (!token) return { ok: false as const, error: "invalid" as const };
    const { session } = token;

    if (claimed.count === 0) {
      if (token.usedAt && now.getTime() - token.usedAt.getTime() <= ROTATION_GRACE_MS) {
        return { ok: false as const, error: "race" as const };
      }
      if (token.usedAt && !session.revokedAt) {
        await tx.authSession.update({
          where: { id: session.id },
          data: { revokedAt: now, revokedReason: "refresh_token_reuse" },
        });
        await recordAudit(tx, {
          tenantId: null,
          actorType: "SYSTEM",
          actorUserId: session.userId,
          action: "auth.refresh_token_reuse_detected",
          entityType: "auth_session",
          entityId: session.id,
        });
        return { ok: false as const, error: "reused" as const };
      }
      return { ok: false as const, error: "invalid" as const };
    }

    if (session.revokedAt || session.expiresAt <= now || session.user.status !== "ACTIVE") {
      return { ok: false as const, error: "invalid" as const };
    }
    const tokens = await issueTokens(
      tx,
      { userId: session.userId, sessionId: session.id, sessionExpiresAt: session.expiresAt },
      now,
    );
    return { ok: true as const, tokens };
  });

  if (!outcome.ok) throw new RefreshError(outcome.error);
  return outcome.tokens;
}

export async function logout(sessionId: string): Promise<void> {
  await systemDb().authSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: "logout" },
  });
}

/**
 * Validates that the session behind an access token is still live. The JWT
 * alone is not trusted for revocation: logout and reuse detection take
 * effect immediately, not after the token expires.
 */
export async function loadSessionUser(userId: string, sessionId: string, now = new Date()): Promise<AuthenticatedUser | null> {
  const session = await systemDb().authSession.findFirst({
    where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: now }, user: { status: "ACTIVE" } },
    select: { user: { select: { id: true, email: true, name: true } } },
  });
  return session?.user ?? null;
}
