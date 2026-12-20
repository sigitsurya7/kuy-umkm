import "server-only";
import { randomBytes } from "node:crypto";
import type { DomainStatus, DomainType } from "@/generated/prisma/client";
import { env } from "@/server/config/env";
import { systemDb } from "@/server/db/clients";
import { isUniqueViolation } from "@/server/db/errors";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, conflict, notFound } from "@/server/errors";
import { log } from "@/server/log";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { assertFeature, loadEntitlements } from "@/server/modules/subscription/limits";
import { classifyHost } from "@/server/modules/tenancy/hostname";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { dns } from "./dns";

/**
 * Custom domains (docs/architecture.md → Domains).
 *
 * Lifecycle: PENDING_VERIFICATION → ACTIVE once a DNS TXT record proves
 * ownership; FAILED when still unproven after VERIFY_WINDOW (the owner can
 * re-check any time); removing a domain deletes its row. Only ACTIVE domains
 * ever resolve to a storefront (router.ts), and only one row per hostname can
 * be ACTIVE across the platform (partial unique index), so an unverified
 * claim by one tenant cannot block or hijack another's domain.
 *
 * Ownership (TXT) and routing (CNAME/A pointing at us) are separate: the
 * domain is activated on ownership; routing and TLS readiness are reported
 * so the owner knows whether visitors can actually reach it.
 */

export const VERIFY_PREFIX = "_umkm-verify";
const TOKEN_PREFIX = "umkm-verify=";
export const VERIFY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CUSTOM_DOMAINS = 5;
/** Special-use names that can never be publicly resolvable or verifiable. */
// RFC 2606 / 6761 / 6762 special-use names and common private suffixes: never publicly resolvable.
const RESERVED_TLDS = new Set(["localhost", "local", "internal", "invalid", "test", "example", "onion", "arpa", "home", "lan", "corp"]);

export type DomainView = {
  id: string;
  hostname: string;
  type: DomainType;
  status: DomainStatus;
  isPrimary: boolean;
  verifiedAt: Date | null;
  lastCheckedAt: Date | null;
  lastCheckError: string | null;
  /** DNS record the owner must create (custom domains not yet active). */
  txt: { name: string; value: string } | null;
};

export type DnsTargets = { cname: string | null; a: string[] };

export type RoutingCheck = { ok: boolean; found: { cname: string[]; a: string[] }; configured: boolean };

const select = {
  id: true,
  hostname: true,
  type: true,
  status: true,
  isPrimary: true,
  verifiedAt: true,
  lastCheckedAt: true,
  lastCheckError: true,
  verificationToken: true,
} as const;

type Row = { id: string; hostname: string; type: DomainType; status: DomainStatus; isPrimary: boolean; verifiedAt: Date | null; lastCheckedAt: Date | null; lastCheckError: string | null; verificationToken: string | null };

function toView(d: Row): DomainView {
  return {
    id: d.id,
    hostname: d.hostname,
    type: d.type,
    status: d.status,
    isPrimary: d.isPrimary,
    verifiedAt: d.verifiedAt,
    lastCheckedAt: d.lastCheckedAt,
    lastCheckError: d.lastCheckError,
    txt: d.type === "CUSTOM" && d.status !== "ACTIVE" && d.verificationToken ? { name: `${VERIFY_PREFIX}.${d.hostname}`, value: `${TOKEN_PREFIX}${d.verificationToken}` } : null,
  };
}

export function dnsTargets(): DnsTargets {
  const e = env();
  return { cname: e.DOMAIN_CNAME_TARGET ?? null, a: e.DOMAIN_A_RECORDS };
}

export async function listDomains(ctx: TenantContext): Promise<DomainView[]> {
  authorize(ctx, "domains.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.tenantDomain.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: [{ isPrimary: "desc" }, { type: "asc" }, { createdAt: "asc" }],
      select,
    });
    return rows.map(toView);
  });
}

/** Everything the Domain page shows. */
export async function getDomainSettings(ctx: TenantContext): Promise<{ domains: DomainView[]; targets: DnsTargets; customDomainIncluded: boolean }> {
  authorize(ctx, "domains.manage");
  return withTenant(ctx.tenantId, async (tx) => {
    const rows = await tx.tenantDomain.findMany({ where: { tenantId: ctx.tenantId }, orderBy: [{ isPrimary: "desc" }, { type: "asc" }, { createdAt: "asc" }], select });
    const entitlements = await loadEntitlements(tx, ctx.tenantId);
    return { domains: rows.map(toView), targets: dnsTargets(), customDomainIncluded: entitlements.customDomain };
  });
}

/** Validates a hostname typed by the owner ("https://Toko.com/" is accepted and normalized). */
export function parseCustomHostname(input: string): string {
  const e = env();
  const raw = input.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const cls = classifyHost(raw, { appHost: e.PLATFORM_APP_HOST, rootDomain: e.PLATFORM_ROOT_DOMAIN });
  const invalid = (message: string) => new AppError("VALIDATION_FAILED", message, { fields: { hostname: [message] } });
  if (cls.kind === "app" || cls.kind === "platform-subdomain" || (cls.kind === "invalid" && raw.endsWith(e.PLATFORM_ROOT_DOMAIN))) {
    throw invalid("Alamat platform tidak bisa ditambahkan sebagai domain sendiri.");
  }
  if (cls.kind !== "custom") throw invalid("Nama domain tidak valid. Contoh: tokoanda.com atau www.tokoanda.com");
  const labels = cls.hostname.split(".");
  const tld = labels[labels.length - 1];
  if (labels.length < 2 || !/^[a-z]{2,63}$/.test(tld) || RESERVED_TLDS.has(tld)) {
    throw invalid("Nama domain tidak valid. Contoh: tokoanda.com atau www.tokoanda.com");
  }
  return cls.hostname;
}

export async function addCustomDomain(ctx: TenantContext, hostnameInput: string, meta: RequestMeta): Promise<DomainView> {
  authorize(ctx, "domains.manage");
  const hostname = parseCustomHostname(hostnameInput);
  try {
    return await withTenant(ctx.tenantId, async (tx) => {
      await assertFeature(tx, ctx.tenantId, "customDomain");
      const count = await tx.tenantDomain.count({ where: { tenantId: ctx.tenantId, type: "CUSTOM" } });
      if (count >= MAX_CUSTOM_DOMAINS) throw new AppError("CONFLICT", `Maksimal ${MAX_CUSTOM_DOMAINS} domain sendiri per bisnis.`);
      const row = await tx.tenantDomain.create({
        data: {
          tenantId: ctx.tenantId,
          hostname,
          type: "CUSTOM",
          status: "PENDING_VERIFICATION",
          verificationToken: randomBytes(16).toString("hex"),
        },
        select,
      });
      await audit(tx, ctx, "domain.added", row.id, { hostname }, meta);
      return toView(row);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("Domain ini sudah ada di daftar Anda.", { field: "hostname" });
    throw error;
  }
}

async function checkOwnership(hostname: string, token: string): Promise<boolean> {
  const records = await dns().txt(`${VERIFY_PREFIX}.${hostname}`);
  return records.some((r) => r.trim() === `${TOKEN_PREFIX}${token}`);
}

/** Does the hostname point at the platform? Reported, not enforced. */
export async function checkRouting(hostname: string): Promise<RoutingCheck> {
  const targets = dnsTargets();
  const configured = !!targets.cname || targets.a.length > 0;
  const cname = await dns().cname(hostname);
  const a = await dns().a(hostname);
  const ok = (!!targets.cname && cname.includes(targets.cname)) || a.some((ip) => targets.a.includes(ip));
  return { ok: configured && ok, found: { cname, a }, configured };
}

type VerifyOutcome = "activated" | "not_found" | "taken";

/**
 * Checks ownership for one pending/failed domain and records the result.
 * DNS is queried outside any transaction; activation re-reads the row.
 */
async function verifyRow(tenantId: string, d: { id: string; hostname: string; verificationToken: string | null }, now: Date): Promise<VerifyOutcome> {
  const owned = d.verificationToken ? await checkOwnership(d.hostname, d.verificationToken) : false;
  const update = (data: { status?: DomainStatus; verifiedAt?: Date; lastCheckError: string | null }) =>
    withTenant(tenantId, (tx) => tx.tenantDomain.updateMany({ where: { id: d.id, tenantId, status: { not: "ACTIVE" } }, data: { ...data, lastCheckedAt: now } }));
  if (!owned) {
    await update({ lastCheckError: `Data TXT ${VERIFY_PREFIX}.${d.hostname} belum ditemukan atau nilainya berbeda.` });
    return "not_found";
  }
  try {
    await update({ status: "ACTIVE", verifiedAt: now, lastCheckError: null });
    return "activated";
  } catch (error) {
    // The partial unique index spans tenants even though RLS hides the other row:
    // another tenant proved ownership first (e.g. the domain changed hands).
    if (!isUniqueViolation(error)) throw error;
    await update({ status: "FAILED", lastCheckError: "Domain ini sudah aktif di bisnis lain di platform." });
    return "taken";
  }
}

export async function verifyDomain(ctx: TenantContext, id: string, meta: RequestMeta, now = new Date()): Promise<{ domain: DomainView; routing: RoutingCheck }> {
  authorize(ctx, "domains.manage");
  const d = await withTenant(ctx.tenantId, (tx) => tx.tenantDomain.findFirst({ where: { id, tenantId: ctx.tenantId }, select }));
  if (!d) throw notFound("Domain");
  if (d.type === "CUSTOM" && d.status !== "ACTIVE") {
    // Plan check before activation: a downgraded tenant cannot activate new domains.
    await withTenant(ctx.tenantId, (tx) => assertFeature(tx, ctx.tenantId, "customDomain"));
    const outcome = await verifyRow(ctx.tenantId, d, now);
    if (outcome === "activated") {
      await withTenant(ctx.tenantId, (tx) => audit(tx, ctx, "domain.verified", d.id, { hostname: d.hostname }, meta));
    }
  }
  const routing = await checkRouting(d.hostname);
  const fresh = await withTenant(ctx.tenantId, (tx) => tx.tenantDomain.findFirstOrThrow({ where: { id, tenantId: ctx.tenantId }, select }));
  return { domain: toView(fresh), routing };
}

/** Canonical URLs, sitemaps and redirects follow the primary domain. */
export async function setPrimaryDomain(ctx: TenantContext, id: string, meta: RequestMeta): Promise<void> {
  authorize(ctx, "domains.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const d = await tx.tenantDomain.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, hostname: true, status: true, type: true, isPrimary: true } });
    if (!d) throw notFound("Domain");
    if (d.status !== "ACTIVE") throw new AppError("CONFLICT", "Hanya domain yang sudah terverifikasi yang bisa dijadikan utama.");
    if (d.isPrimary) return;
    if (d.type === "CUSTOM") await assertFeature(tx, ctx.tenantId, "customDomain");
    // Partial unique index allows one primary: clear the old one first.
    await tx.tenantDomain.updateMany({ where: { tenantId: ctx.tenantId, isPrimary: true }, data: { isPrimary: false } });
    await tx.tenantDomain.update({ where: { id: d.id }, data: { isPrimary: true } });
    await audit(tx, ctx, "domain.primary_set", d.id, { hostname: d.hostname }, meta);
  });
}

/** Removing the primary custom domain makes the platform subdomain primary again. */
export async function removeDomain(ctx: TenantContext, id: string, meta: RequestMeta): Promise<void> {
  authorize(ctx, "domains.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    const d = await tx.tenantDomain.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, hostname: true, type: true, isPrimary: true } });
    if (!d) throw notFound("Domain");
    if (d.type !== "CUSTOM") throw new AppError("CONFLICT", "Subdomain platform tidak bisa dihapus.");
    await tx.tenantDomain.delete({ where: { id: d.id } });
    if (d.isPrimary) await restorePlatformPrimary(tx, ctx.tenantId);
    await audit(tx, ctx, "domain.removed", d.id, { hostname: d.hostname }, meta);
  });
}

async function restorePlatformPrimary(tx: TenantTx, tenantId: string) {
  await tx.tenantDomain.updateMany({ where: { tenantId, type: "PLATFORM_SUBDOMAIN", status: "ACTIVE" }, data: { isPrimary: true } });
}

/**
 * Background re-check of pending claims (scripts/worker.ts), so a domain
 * activates soon after the owner adds the TXT record even if they never
 * press "check". Claims still unproven after VERIFY_WINDOW become FAILED.
 */
export async function recheckPendingDomains(now = new Date(), batch = 50): Promise<{ checked: number; activated: number; failed: number }> {
  // systemDb: listing due claims spans tenants (ids and hostnames only, like
  // commerce/expiry.ts); every change then runs in that tenant's withTenant().
  const db = systemDb();
  const due = await db.tenantDomain.findMany({
    where: {
      type: "CUSTOM",
      status: "PENDING_VERIFICATION",
      OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(now.getTime() - 10 * 60 * 1000) } }],
      tenant: { status: "ACTIVE" },
    },
    orderBy: { lastCheckedAt: { sort: "asc", nulls: "first" } },
    take: batch,
    select: { id: true, tenantId: true, hostname: true, verificationToken: true, createdAt: true },
  });
  let activated = 0;
  let failed = 0;
  for (const d of due) {
    try {
      const outcome = await verifyRow(d.tenantId, d, now);
      if (outcome === "activated") {
        activated++;
        await withTenant(d.tenantId, (tx) =>
          recordAudit(tx, { tenantId: d.tenantId, actorType: "SYSTEM", action: "domain.verified", entityType: "domain", entityId: d.id, metadata: { hostname: d.hostname } }),
        );
      } else if (outcome === "not_found" && now.getTime() - d.createdAt.getTime() > VERIFY_WINDOW_MS) {
        await withTenant(d.tenantId, (tx) => tx.tenantDomain.updateMany({ where: { id: d.id, tenantId: d.tenantId, status: "PENDING_VERIFICATION" }, data: { status: "FAILED" } }));
        failed++;
      }
    } catch (error) {
      log.warn("domain_recheck_failed", { domainId: d.id, error });
    }
  }
  return { checked: due.length, activated, failed };
}

/**
 * Is this hostname allowed a TLS certificate? Used by the certificate
 * issuer (scripts/domain-certs.ts or a reverse proxy's on-demand "ask" hook):
 * only ACTIVE domains of ACTIVE tenants, so nobody can make the server
 * request certificates for arbitrary names.
 */
export async function isCertificateAllowed(hostname: string): Promise<boolean> {
  const e = env();
  const cls = classifyHost(hostname, { appHost: e.PLATFORM_APP_HOST, rootDomain: e.PLATFORM_ROOT_DOMAIN });
  if (cls.kind === "app") return true;
  if (cls.kind !== "custom" && cls.kind !== "platform-subdomain") return false;
  // systemDb: a hostname lookup before any tenant is known (same as storefront-host.ts).
  const d = await systemDb().tenantDomain.findFirst({ where: { hostname: cls.hostname, status: "ACTIVE", tenant: { status: "ACTIVE" } }, select: { id: true } });
  return !!d;
}

function audit(tx: TenantTx, ctx: TenantContext, action: string, id: string, metadata: Record<string, string>, meta: RequestMeta) {
  return recordAudit(tx, { tenantId: ctx.tenantId, actorType: "USER", actorUserId: ctx.userId, action, entityType: "domain", entityId: id, metadata, meta });
}
