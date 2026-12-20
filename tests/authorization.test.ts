import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectDb } from "@/server/db/clients";
import { ALL_PERMISSIONS, permissionsFor } from "@/server/modules/authorization/permissions";
import { addMember, listMembers, removeMember, updateMember } from "@/server/modules/tenancy/member.service";
import { contextFor, createTenantWithOwner, createUser, meta } from "./support/fixtures";

describe("role → permission mapping", () => {
  it("gives OWNER everything, ADMIN all but owner-only, STAFF only valid explicit grants", () => {
    expect(permissionsFor("OWNER", []).size).toBe(ALL_PERMISSIONS.length);
    const admin = permissionsFor("ADMIN", []);
    expect(admin.has("domains.manage")).toBe(false);
    expect(admin.has("payments.manage")).toBe(false);
    expect(admin.has("members.manage")).toBe(true);
    const staff = permissionsFor("STAFF", ["orders.view", "not.a.permission", "members.manage"]);
    expect([...staff].sort()).toEqual(["members.manage", "orders.view"]);
  });

  it("ignores grants on OWNER/ADMIN rows rather than widening them", () => {
    expect(permissionsFor("ADMIN", ["domains.manage"]).has("domains.manage")).toBe(false);
  });
});

describe("member management authorization", () => {
  let t: Awaited<ReturnType<typeof createTenantWithOwner>>;

  beforeAll(async () => {
    t = await createTenantWithOwner("rbac");
  });
  afterAll(disconnectDb);

  it("staff without members.manage cannot list or add members", async () => {
    const staffUser = await createUser("Staf");
    await addMember(t.ctx, { email: staffUser.email, role: "STAFF", permissions: ["orders.view"] }, meta);
    const staffCtx = await contextFor(staffUser.id, t.tenant.id);

    const newcomer = await createUser("Calon");
    await expect(listMembers(staffCtx)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(addMember(staffCtx, { email: newcomer.email, role: "STAFF", permissions: [] }, meta)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("an ADMIN can manage STAFF but cannot create or modify ADMIN/OWNER", async () => {
    const adminUser = await createUser("Admin");
    await addMember(t.ctx, { email: adminUser.email, role: "ADMIN", permissions: [] }, meta);
    const adminCtx = await contextFor(adminUser.id, t.tenant.id);

    const staff = await createUser("Staf 2");
    const added = await addMember(adminCtx, { email: staff.email, role: "STAFF", permissions: ["products.view"] }, meta);
    expect(added.role).toBe("STAFF");

    const other = await createUser("Admin 2");
    await expect(addMember(adminCtx, { email: other.email, role: "ADMIN", permissions: [] }, meta)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(updateMember(adminCtx, added.id, { role: "ADMIN", permissions: [] }, meta)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(removeMember(adminCtx, t.ctx.memberId, meta)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("a staff member granted members.manage still cannot touch ADMIN/OWNER roles", async () => {
    const lead = await createUser("Staf Kepala");
    await addMember(t.ctx, { email: lead.email, role: "STAFF", permissions: ["members.manage"] }, meta);
    const leadCtx = await contextFor(lead.id, t.tenant.id);
    const target = await createUser("Target");
    await expect(addMember(leadCtx, { email: target.email, role: "STAFF", permissions: [] }, meta)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("nobody can change their own membership", async () => {
    await expect(updateMember(t.ctx, t.ctx.memberId, { role: "STAFF", permissions: [] }, meta)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  // Note: "no owner left" is also guarded in the service (assertAnotherOwner), but
  // it is unreachable through these rules — only an owner may change an owner and
  // nobody may change themselves, so the acting owner always remains. The guard is
  // defence in depth; this test covers the rules that make it unreachable.
  it("only an owner can demote or remove an owner, so a tenant always keeps one", async () => {
    const second = await createUser("Pemilik Kedua");
    const m = await addMember(t.ctx, { email: second.email, role: "ADMIN", permissions: [] }, meta);
    const promoted = await updateMember(t.ctx, m.id, { role: "OWNER", permissions: [] }, meta);
    const secondCtx = await contextFor(second.id, t.tenant.id);

    // Now the original owner can be demoted by the second owner…
    await updateMember(secondCtx, t.ctx.memberId, { role: "ADMIN", permissions: [] }, meta);
    // …but the remaining sole owner cannot be removed by anyone.
    const firstNowAdmin = await contextFor(t.owner.id, t.tenant.id);
    await expect(removeMember(firstNowAdmin, promoted.id, meta)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await listMembers(secondCtx)).filter((x) => x.role === "OWNER")).toHaveLength(1);
  });

  it("strips grants when a member is not STAFF and rejects unknown permissions", async () => {
    const u = await createUser("Admin Grant");
    const { addMemberSchema } = await import("@/server/modules/tenancy/schemas");
    const parsed = addMemberSchema.parse({ email: u.email, role: "ADMIN", permissions: ["orders.view"] });
    expect(parsed.permissions).toEqual([]);
    expect(addMemberSchema.safeParse({ email: u.email, role: "STAFF", permissions: ["root.everything"] }).success).toBe(false);
  });

  it("cannot manage a member of another tenant through its own context", async () => {
    const other = await createTenantWithOwner("lain");
    await expect(removeMember(t.ctx, other.ctx.memberId, meta)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateMember(t.ctx, other.ctx.memberId, { role: "STAFF", permissions: [] }, meta)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
