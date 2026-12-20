import { afterAll, describe, expect, it } from "vitest";
import { disconnectDb, systemDb } from "@/server/db/clients";
import {
  loadSessionUser,
  login,
  logout,
  refresh,
  register,
  RefreshError,
} from "@/server/modules/identity/auth.service";
import { verifyAccessToken } from "@/server/modules/identity/tokens";
import { meta, uniq } from "./support/fixtures";

const password = "kata-sandi-yang-kuat";

async function newAccount() {
  const email = `auth-${uniq()}@example.test`;
  const result = await register({ name: "Uji Auth", email, password }, meta);
  return { email, ...result };
}

async function sessionOf(accessToken: string) {
  const v = await verifyAccessToken(accessToken);
  if (!v.ok) throw new Error("token did not verify");
  return v.claims;
}

describe("authentication", () => {
  afterAll(disconnectDb);

  it("registers, stores only a password hash, and issues a valid session", async () => {
    const { user, tokens, email } = await newAccount();
    const row = await systemDb().user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.passwordHash).not.toContain(password);
    expect(row.passwordHash.startsWith("$argon2id$")).toBe(true);

    const claims = await sessionOf(tokens.accessToken);
    expect(claims.userId).toBe(user.id);
    expect(await loadSessionUser(claims.userId, claims.sessionId)).toMatchObject({ id: user.id, email });

    const stored = await systemDb().refreshToken.findMany({ where: { sessionId: claims.sessionId } });
    expect(stored).toHaveLength(1);
    expect(stored[0].tokenHash).not.toBe(tokens.refreshToken);
  });

  it("rejects duplicate email regardless of case", async () => {
    const { email } = await newAccount();
    await expect(register({ name: "Lain", email: email.toLowerCase(), password }, meta)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("gives the same error for unknown email and wrong password", async () => {
    const { email } = await newAccount();
    const wrong = await login({ email, password: "salah-salah-salah" }, meta).catch((e) => e);
    const unknown = await login({ email: `nobody-${uniq()}@example.test`, password }, meta).catch((e) => e);
    expect(wrong.code).toBe("UNAUTHENTICATED");
    expect(unknown.code).toBe("UNAUTHENTICATED");
    expect(wrong.message).toBe(unknown.message);
  });

  it("rotates refresh tokens: the old token stops working, the new one works", async () => {
    const { tokens } = await newAccount();
    const t0 = new Date();
    const second = await refresh(tokens.refreshToken, t0);
    expect(second.refreshToken).not.toBe(tokens.refreshToken);
    const third = await refresh(second.refreshToken, new Date(t0.getTime() + 1000));
    expect(third.accessToken).toBeTruthy();
  });

  it("treats reuse of a rotated token as theft and revokes the session", async () => {
    const { tokens } = await newAccount();
    const claims = await sessionOf(tokens.accessToken);
    const t0 = new Date();
    const rotated = await refresh(tokens.refreshToken, t0);

    // Old token replayed well after the grace window.
    const later = new Date(t0.getTime() + 60_000);
    await expect(refresh(tokens.refreshToken, later)).rejects.toMatchObject({ details: { reason: "reused" } });

    // The whole session is gone, including the legitimately rotated token.
    expect(await loadSessionUser(claims.userId, claims.sessionId)).toBeNull();
    await expect(refresh(rotated.refreshToken, later)).rejects.toBeInstanceOf(RefreshError);

    const audit = await systemDb().auditLog.findFirst({
      where: { action: "auth.refresh_token_reuse_detected", entityId: claims.sessionId },
    });
    expect(audit).not.toBeNull();
  });

  it("lets exactly one of two concurrent refreshes win, without revoking the session", async () => {
    const { tokens } = await newAccount();
    const claims = await sessionOf(tokens.accessToken);
    const results = await Promise.allSettled([refresh(tokens.refreshToken), refresh(tokens.refreshToken)]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ details: { reason: "race" } });
    expect(await loadSessionUser(claims.userId, claims.sessionId)).not.toBeNull();
  });

  it("logout invalidates the session immediately, before the access token expires", async () => {
    const { tokens } = await newAccount();
    const claims = await sessionOf(tokens.accessToken);
    await logout(claims.sessionId);
    expect((await verifyAccessToken(tokens.accessToken)).ok).toBe(true);
    expect(await loadSessionUser(claims.userId, claims.sessionId)).toBeNull();
    await expect(refresh(tokens.refreshToken)).rejects.toBeInstanceOf(RefreshError);
  });

  it("rejects tampered and foreign access tokens", async () => {
    const { tokens } = await newAccount();
    const [h, p, s] = tokens.accessToken.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ sub: "x", sid: "y" })).toString("base64url");
    expect((await verifyAccessToken(`${h}.${forgedPayload}.${s}`)).ok).toBe(false);
    expect((await verifyAccessToken(`${h}.${p}.${s.slice(0, -2)}xx`)).ok).toBe(false);
    const noneAlg = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${p}.`;
    expect((await verifyAccessToken(noneAlg)).ok).toBe(false);
  });
});
