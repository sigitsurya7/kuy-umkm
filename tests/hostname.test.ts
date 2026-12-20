import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectDb, systemDb } from "@/server/db/clients";
import { classifyHost, isValidSlug, normalizeHost, slugify } from "@/server/modules/tenancy/hostname";
import { resolveStorefrontHost } from "@/server/modules/tenancy/storefront-host";
import { createTenantWithOwner } from "./support/fixtures";

const config = { appHost: "app.platform.test", rootDomain: "platform.test" };

describe("hostname parsing", () => {
  it.each([
    ["Toko.Platform.Test:443", "toko.platform.test"],
    ["tokobunga.com.", "tokobunga.com"],
    ["  shop.example.co.id ", "shop.example.co.id"],
  ])("normalizes %s", (raw, expected) => {
    expect(normalizeHost(raw)).toBe(expected);
  });

  it.each([
    "",
    "evil.com/path",
    "user@evil.com",
    "[::1]",
    "a..b",
    "-bad.com",
    "bad-.com",
    "tоko.com", // Cyrillic о
    "evil.com\r\nX-Injected: 1",
    "a".repeat(64) + ".com",
  ])("rejects malformed host %j", (raw) => {
    expect(normalizeHost(raw)).toBeNull();
  });

  it("classifies hosts", () => {
    expect(classifyHost("app.platform.test", config)).toEqual({ kind: "app" });
    expect(classifyHost("toko.platform.test", config)).toEqual({
      kind: "platform-subdomain",
      hostname: "toko.platform.test",
      slug: "toko",
    });
    expect(classifyHost("tokobunga.com", config)).toEqual({ kind: "custom", hostname: "tokobunga.com" });
    expect(classifyHost("platform.test", config).kind).toBe("invalid");
    expect(classifyHost("www.platform.test", config).kind).toBe("invalid");
    expect(classifyHost("admin.platform.test", config).kind).toBe("invalid");
    expect(classifyHost("a.b.platform.test", config).kind).toBe("invalid");
    expect(classifyHost(null, config).kind).toBe("invalid");
  });

  it("slug rules", () => {
    expect(slugify("Toko Bunga Melati")).toBe("toko-bunga-melati");
    expect(slugify("Kopi Ñusantara!! ")).toBe("kopi-nusantara");
    expect(isValidSlug("toko-bunga")).toBe(true);
    expect(isValidSlug("ab")).toBe(false);
    expect(isValidSlug("admin")).toBe(false);
    expect(isValidSlug("toko--bunga")).toBe(false);
    expect(isValidSlug("-toko")).toBe(false);
  });
});

describe("storefront host resolution", () => {
  let t: Awaited<ReturnType<typeof createTenantWithOwner>>;

  beforeAll(async () => {
    t = await createTenantWithOwner("host");
  });
  afterAll(disconnectDb);

  it("resolves the tenant's active platform subdomain", async () => {
    const host = `${t.tenant.slug}.platform.test`;
    expect(await resolveStorefrontHost(host.toUpperCase() + ":443")).toEqual({
      tenantId: t.tenant.id,
      hostname: host,
      primaryHostname: host,
      isPrimary: true,
    });
  });

  it("never resolves unknown hosts, the app host, or the platform apex", async () => {
    expect(await resolveStorefrontHost("unknown.platform.test")).toBeNull();
    expect(await resolveStorefrontHost("random-domain.example")).toBeNull();
    expect(await resolveStorefrontHost("app.platform.test")).toBeNull();
    expect(await resolveStorefrontHost("platform.test")).toBeNull();
  });

  it("does not serve a custom domain until it is verified (ACTIVE)", async () => {
    const hostname = `shop-${t.tenant.slug}.example`;
    await systemDb().tenantDomain.create({
      data: { tenantId: t.tenant.id, hostname, type: "CUSTOM", status: "PENDING_VERIFICATION", verificationToken: "x" },
    });
    expect(await resolveStorefrontHost(hostname)).toBeNull();

    await systemDb().tenantDomain.update({ where: { tenantId_hostname: { tenantId: t.tenant.id, hostname } }, data: { status: "FAILED" } });
    expect(await resolveStorefrontHost(hostname)).toBeNull();

    await systemDb().tenantDomain.update({ where: { tenantId_hostname: { tenantId: t.tenant.id, hostname } }, data: { status: "ACTIVE", verifiedAt: new Date() } });
    // Served, but canonical still points to the primary host.
    expect(await resolveStorefrontHost(hostname)).toMatchObject({
      tenantId: t.tenant.id,
      isPrimary: false,
      primaryHostname: `${t.tenant.slug}.platform.test`,
    });
  });

  it("enforces one primary domain per tenant and primary-must-be-active in the database", async () => {
    const hostname = `second-${t.tenant.slug}.example`;
    await expect(
      systemDb().tenantDomain.create({
        data: { tenantId: t.tenant.id, hostname, type: "CUSTOM", status: "ACTIVE", isPrimary: true },
      }),
    ).rejects.toThrow();
    await expect(
      systemDb().tenantDomain.create({
        data: { tenantId: t.tenant.id, hostname, type: "CUSTOM", status: "PENDING_VERIFICATION", isPrimary: true },
      }),
    ).rejects.toThrow();
  });

  it("stops serving a suspended tenant", async () => {
    const other = await createTenantWithOwner("suspend");
    const host = `${other.tenant.slug}.platform.test`;
    expect(await resolveStorefrontHost(host)).not.toBeNull();
    await systemDb().tenant.update({ where: { id: other.tenant.id }, data: { status: "SUSPENDED" } });
    expect(await resolveStorefrontHost(host)).toBeNull();
  });
});
