import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { appDb, disconnectDb, systemDb } from "@/server/db/clients";
import { withTenant } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { resolveTenantContext } from "@/server/modules/tenancy/tenant-context";
import { createTenantWithOwner } from "./support/fixtures";

/**
 * These tests deliberately query WITHOUT tenant filters to prove the database
 * (RLS + grants), not just the repositories, enforces isolation.
 */
describe("tenant isolation", () => {
  let a: Awaited<ReturnType<typeof createTenantWithOwner>>;
  let b: Awaited<ReturnType<typeof createTenantWithOwner>>;

  beforeAll(async () => {
    a = await createTenantWithOwner("alpha");
    b = await createTenantWithOwner("beta");
  });
  afterAll(disconnectDb);

  it("unfiltered reads inside a tenant transaction only return that tenant's rows", async () => {
    const result = await withTenant(a.tenant.id, async (tx) => ({
      tenants: await tx.tenant.findMany(),
      members: await tx.tenantMember.findMany(),
      profiles: await tx.businessProfile.findMany(),
      domains: await tx.tenantDomain.findMany(),
      audit: await tx.auditLog.findMany(),
    }));
    expect(result.tenants.map((t) => t.id)).toEqual([a.tenant.id]);
    for (const rows of [result.members, result.profiles, result.domains, result.audit]) {
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.tenantId === a.tenant.id)).toBe(true);
    }
  });

  it("fails closed: the tenant role sees nothing when no tenant is pinned", async () => {
    const db = appDb();
    expect(await db.tenant.count()).toBe(0);
    expect(await db.tenantMember.count()).toBe(0);
    expect(await db.businessProfile.count()).toBe(0);
    expect(await db.user.count()).toBe(0);
  });

  it("cannot read another tenant's rows by id", async () => {
    const found = await withTenant(a.tenant.id, (tx) =>
      tx.businessProfile.findUnique({ where: { tenantId: b.tenant.id } }),
    );
    expect(found).toBeNull();
  });

  it("cannot update or delete another tenant's rows", async () => {
    const outcome = await withTenant(a.tenant.id, async (tx) => ({
      updated: await tx.businessProfile.updateMany({ where: { tenantId: b.tenant.id }, data: { name: "Dibajak" } }),
      deleted: await tx.tenantMember.deleteMany({ where: { tenantId: b.tenant.id } }),
    }));
    expect(outcome.updated.count).toBe(0);
    expect(outcome.deleted.count).toBe(0);
    const profile = await systemDb().businessProfile.findUniqueOrThrow({ where: { tenantId: b.tenant.id } });
    expect(profile.name).toBe("Bisnis beta");
  });

  it("cannot insert rows that belong to another tenant", async () => {
    await expect(
      withTenant(a.tenant.id, (tx) =>
        tx.tenantMember.create({ data: { tenantId: b.tenant.id, userId: a.owner.id, role: "OWNER" } }),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("only exposes users who are members of the pinned tenant", async () => {
    const visible = await withTenant(a.tenant.id, (tx) => tx.user.findMany({ select: { id: true } }));
    expect(visible.map((u) => u.id)).toEqual([a.owner.id]);
  });

  it("has no access to identity tables from the tenant role", async () => {
    await expect(withTenant(a.tenant.id, (tx) => tx.authSession.findMany())).rejects.toThrow(/permission denied/i);
    await expect(withTenant(a.tenant.id, (tx) => tx.refreshToken.findMany())).rejects.toThrow(/permission denied/i);
  });

  it("does not resolve a tenant context for a non-member (same answer as a missing tenant)", async () => {
    const attempt = resolveTenantContext(a.owner.id, { id: b.tenant.id });
    await expect(attempt).rejects.toBeInstanceOf(AppError);
    await expect(attempt).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(resolveTenantContext(a.owner.id, { slug: b.tenant.slug })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(resolveTenantContext(a.owner.id, { id: "not-a-uuid" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses a malformed tenant id before touching the database", async () => {
    await expect(withTenant("' OR 1=1 --", async () => 1)).rejects.toThrow(/must be a UUID/);
  });

  it("does not leak the pinned tenant to the next transaction on the same pool", async () => {
    await withTenant(a.tenant.id, (tx) => tx.tenant.count());
    // set_config(..., true) is transaction-local; a fresh query is unpinned.
    expect(await appDb().tenant.count()).toBe(0);
  });

  it("keeps the audit log append-only, even for the schema owner", async () => {
    const owner = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.TEST_OWNER_DATABASE_URL! }),
    });
    try {
      await expect(owner.auditLog.updateMany({ data: { action: "tampered" } })).rejects.toThrow(/append-only/);
      await expect(owner.auditLog.deleteMany({})).rejects.toThrow(/append-only/);
    } finally {
      await owner.$disconnect();
    }
  });
});
