import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { disconnectDb, systemDb } from "@/server/db/clients";
import { AppError } from "@/server/errors";
import { setDnsForTests, type DnsLookup } from "@/server/modules/domains/dns";
import {
  addCustomDomain,
  isCertificateAllowed,
  listDomains,
  parseCustomHostname,
  recheckPendingDomains,
  removeDomain,
  setPrimaryDomain,
  VERIFY_PREFIX,
  VERIFY_WINDOW_MS,
  verifyDomain,
} from "@/server/modules/domains/domain.service";
import { routeStorefrontRequest } from "@/server/modules/storefront/router";
import { publishWebsite } from "@/server/modules/website/website.service";
import { addMember } from "@/server/modules/tenancy/member.service";
import { contextFor, createTenantWithOwner, createUser, meta, uniq } from "./support/fixtures";

/** Fake DNS: TXT records set by the test; nothing else resolves. */
const txt = new Map<string, string[]>();
const fakeDns: DnsLookup = { txt: async (name) => txt.get(name) ?? [], cname: async () => [], a: async () => [] };

async function errorOf(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

const publishRecord = (hostname: string, token: string) => txt.set(`${VERIFY_PREFIX}.${hostname}`, [`umkm-verify=${token}`]);
const tokenOf = (d: { txt: { value: string } | null }) => d.txt!.value.replace("umkm-verify=", "");

beforeAll(() => setDnsForTests(fakeDns));
afterEach(() => txt.clear());
afterAll(async () => {
  setDnsForTests(null);
  await disconnectDb();
});

describe("custom domains: registration and ownership (spec 13)", () => {
  it("normalizes input and refuses platform hosts, bare words and reserved TLDs", async () => {
    expect(parseCustomHostname(" https://Toko-Kita.COM/produk ")).toBe("toko-kita.com");
    for (const bad of ["app.platform.test", "toko.platform.test", "platform.test", "localhost", "toko", "toko.local", "toko.test", "1.2.3.4", "bad host.com"]) {
      expect(() => parseCustomHostname(bad), bad).toThrow(AppError);
    }
  });

  it("does not route an unverified domain, activates it only with the right TXT token, then routes it", async () => {
    const t = await createTenantWithOwner("domain");
    await publishWebsite(t.ctx, meta);
    const hostname = `toko-${uniq()}.com`;
    const added = await addCustomDomain(t.ctx, hostname, meta);
    expect(added).toMatchObject({ hostname, type: "CUSTOM", status: "PENDING_VERIFICATION", isPrimary: false });
    expect(added.txt?.name).toBe(`${VERIFY_PREFIX}.${hostname}`);
    expect(await routeStorefrontRequest(hostname, "/", "")).toEqual({ kind: "not-found", tenantId: null });
    expect(await isCertificateAllowed(hostname)).toBe(false);

    // No record, then a wrong token: stays pending with an explanation.
    let r = await verifyDomain(t.ctx, added.id, meta);
    expect(r.domain.status).toBe("PENDING_VERIFICATION");
    expect(r.domain.lastCheckError).toMatch(/TXT/);
    publishRecord(hostname, "salah");
    r = await verifyDomain(t.ctx, added.id, meta);
    expect(r.domain.status).toBe("PENDING_VERIFICATION");

    publishRecord(hostname, tokenOf(added));
    r = await verifyDomain(t.ctx, added.id, meta);
    expect(r.domain).toMatchObject({ status: "ACTIVE", lastCheckError: null, txt: null });
    expect(r.routing.configured).toBe(false);
    expect(await isCertificateAllowed(hostname)).toBe(true);

    // Verified but not primary → redirects to the primary (platform) host.
    const primary = (await listDomains(t.ctx)).find((d) => d.isPrimary)!;
    expect(primary.type).toBe("PLATFORM_SUBDOMAIN");
    expect(await routeStorefrontRequest(hostname, "/tentang", "")).toEqual({ kind: "redirect", location: `https://${primary.hostname}/tentang` });

    // Primary switch: the custom host serves, the platform host redirects to it.
    await setPrimaryDomain(t.ctx, added.id, meta);
    expect(await routeStorefrontRequest(hostname, "/", "")).toEqual({ kind: "rewrite", tenantId: t.tenant.id, path: "/" });
    expect(await routeStorefrontRequest(primary.hostname, "/", "?a=1")).toEqual({ kind: "redirect", location: `https://${hostname}/?a=1` });
    const primaries = (await listDomains(t.ctx)).filter((d) => d.isPrimary);
    expect(primaries.map((d) => d.hostname)).toEqual([hostname]);

    // Removing it restores the platform subdomain and stops routing the host.
    await removeDomain(t.ctx, added.id, meta);
    expect((await listDomains(t.ctx)).map((d) => [d.hostname, d.isPrimary])).toEqual([[primary.hostname, true]]);
    expect(await routeStorefrontRequest(hostname, "/", "")).toEqual({ kind: "not-found", tenantId: null });
    expect(await isCertificateAllowed(hostname)).toBe(false);

    const actions = await systemDb().auditLog.findMany({ where: { tenantId: t.tenant.id, entityType: "domain" }, orderBy: { createdAt: "asc" }, select: { action: true } });
    expect(actions.map((a) => a.action)).toEqual(["domain.added", "domain.verified", "domain.primary_set", "domain.removed"]);
  });

  it("refuses to make a pending domain primary or to remove the platform subdomain", async () => {
    const t = await createTenantWithOwner("domain-pending");
    const d = await addCustomDomain(t.ctx, `pending-${uniq()}.id`, meta);
    expect((await errorOf(setPrimaryDomain(t.ctx, d.id, meta))).code).toBe("CONFLICT");
    const platform = (await listDomains(t.ctx)).find((x) => x.type === "PLATFORM_SUBDOMAIN")!;
    expect((await errorOf(removeDomain(t.ctx, platform.id, meta))).code).toBe("CONFLICT");
    expect((await errorOf(addCustomDomain(t.ctx, d.hostname, meta))).code).toBe("CONFLICT");
  });

  it("lets two tenants claim one hostname, but only the one proving ownership activates it", async () => {
    const hostname = `rebutan-${uniq()}.com`;
    const squatter = await createTenantWithOwner("penyerobot");
    const owner = await createTenantWithOwner("pemilik");
    // A pending claim never blocks the real owner from registering.
    const claim = await addCustomDomain(squatter.ctx, hostname, meta);
    const real = await addCustomDomain(owner.ctx, hostname, meta);
    expect(tokenOf(claim)).not.toBe(tokenOf(real));

    publishRecord(hostname, tokenOf(real));
    expect((await verifyDomain(squatter.ctx, claim.id, meta)).domain.status).toBe("PENDING_VERIFICATION");
    expect((await verifyDomain(owner.ctx, real.id, meta)).domain.status).toBe("ACTIVE");

    // The domain later changes hands: the other tenant proves ownership, but
    // the hostname is already active elsewhere and must not be taken over.
    publishRecord(hostname, tokenOf(claim));
    const r = await verifyDomain(squatter.ctx, claim.id, meta);
    expect(r.domain.status).toBe("FAILED");
    expect(r.domain.lastCheckError).toMatch(/bisnis lain/);
    const active = await systemDb().tenantDomain.findMany({ where: { hostname, status: "ACTIVE" }, select: { tenantId: true } });
    expect(active).toEqual([{ tenantId: owner.tenant.id }]);
  });

  it("is invisible across tenants and needs domains.manage", async () => {
    const a = await createTenantWithOwner("domain-a");
    const b = await createTenantWithOwner("domain-b");
    const d = await addCustomDomain(a.ctx, `rahasia-${uniq()}.com`, meta);
    expect((await errorOf(verifyDomain(b.ctx, d.id, meta))).code).toBe("NOT_FOUND");
    expect((await errorOf(removeDomain(b.ctx, d.id, meta))).code).toBe("NOT_FOUND");
    expect((await listDomains(b.ctx)).some((x) => x.id === d.id)).toBe(false);

    const staff = await createUser("Staf");
    await addMember(a.ctx, { email: staff.email, role: "STAFF", permissions: ["catalog.view"] }, meta);
    const staffCtx = await contextFor(staff.id, a.tenant.id);
    expect((await errorOf(listDomains(staffCtx))).code).toBe("FORBIDDEN");
    expect((await errorOf(addCustomDomain(staffCtx, `staf-${uniq()}.com`, meta))).code).toBe("FORBIDDEN");
  });

  it("background re-check activates proven claims and fails stale ones after the window", async () => {
    const t = await createTenantWithOwner("domain-worker");
    const proven = await addCustomDomain(t.ctx, `cepat-${uniq()}.com`, meta);
    const stale = await addCustomDomain(t.ctx, `lambat-${uniq()}.com`, meta);
    publishRecord(proven.hostname, tokenOf(proven));

    const later = new Date(Date.now() + VERIFY_WINDOW_MS + 60_000);
    // Other tests' pending claims are in the batch too; only ours are asserted.
    await recheckPendingDomains(later, 1000);
    const rows = await systemDb().tenantDomain.findMany({ where: { id: { in: [proven.id, stale.id] } }, select: { id: true, status: true } });
    expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({ [proven.id]: "ACTIVE", [stale.id]: "FAILED" });
    const verified = await systemDb().auditLog.findFirst({ where: { tenantId: t.tenant.id, action: "domain.verified", entityId: proven.id }, select: { actorType: true } });
    expect(verified?.actorType).toBe("SYSTEM");
  });

  it("refuses custom domains when the plan does not include them", async () => {
    const t = await createTenantWithOwner("domain-plan");
    const pending = await addCustomDomain(t.ctx, `turun-${uniq()}.com`, meta);
    const plan = await systemDb().plan.create({
      data: { code: `tanpa-domain-${uniq()}`, name: "Tanpa domain", priceMonthly: 0, entitlements: { maxProducts: null, maxStaff: null, maxWarehouses: null, customDomain: false, onlinePayments: false } },
    });
    await systemDb().tenantSubscription.update({ where: { tenantId: t.tenant.id }, data: { planId: plan.id } });

    const err = await errorOf(addCustomDomain(t.ctx, `baru-${uniq()}.com`, meta));
    expect(err.code).toBe("FORBIDDEN");
    expect(err.details).toMatchObject({ reason: "PLAN_FEATURE" });
    // An existing pending claim cannot be activated after the downgrade either.
    publishRecord(pending.hostname, tokenOf(pending));
    expect((await errorOf(verifyDomain(t.ctx, pending.id, meta))).details).toMatchObject({ reason: "PLAN_FEATURE" });
  });
});
