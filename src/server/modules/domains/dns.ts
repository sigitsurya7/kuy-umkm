import "server-only";
import { Resolver } from "node:dns/promises";

/**
 * DNS lookups used by custom-domain verification. Production uses the
 * system's resolver; tests replace it (setDnsForTests) because real DNS is
 * neither deterministic nor available offline.
 */
export type DnsLookup = {
  txt(name: string): Promise<string[]>;
  cname(name: string): Promise<string[]>;
  a(name: string): Promise<string[]>;
};

const NO_RECORD = new Set(["ENODATA", "ENOTFOUND", "ESERVFAIL", "ENONAME", "ENOTIMP", "EREFUSED"]);

function systemDns(): DnsLookup {
  const resolver = new Resolver({ timeout: 5000, tries: 2 });
  // A missing record is an answer ("not set up yet"), not an error.
  const safe = async <T>(fn: () => Promise<T>, empty: T): Promise<T> => {
    try {
      return await fn();
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && NO_RECORD.has(String(error.code))) return empty;
      throw error;
    }
  };
  return {
    txt: (name) => safe(async () => (await resolver.resolveTxt(name)).map((chunks) => chunks.join("")), []),
    cname: (name) => safe(async () => (await resolver.resolveCname(name)).map((h) => h.toLowerCase().replace(/\.$/, "")), []),
    a: (name) => safe(() => resolver.resolve4(name), []),
  };
}

let override: DnsLookup | null = null;

export function dns(): DnsLookup {
  return override ?? systemDns();
}

export function setDnsForTests(lookup: DnsLookup | null) {
  override = lookup;
}
