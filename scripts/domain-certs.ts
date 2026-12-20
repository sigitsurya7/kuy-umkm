/**
 * Issues Let's Encrypt certificates for verified custom domains (HTTP-01 via
 * the Nginx ACME webroot, deploy/nginx/umkm-platform.conf). Run from cron on
 * the web server as root, e.g. every 15 minutes:
 *
 *   npm run domain-certs -- --email ops@contoh.id
 *   npm run domain-certs -- --email ops@contoh.id --dry-run    # print only
 *   npm run domain-certs -- --email ops@contoh.id --prune      # also delete certs of removed domains
 *
 * Only ACTIVE custom domains of ACTIVE tenants are considered (the same rule as
 * isCertificateAllowed), and only when their DNS already points at this
 * server, so the server never requests certificates for arbitrary names and
 * does not burn Let's Encrypt's failed-validation limit. A failure is retried
 * after BACKOFF_HOURS. Renewal is certbot's own `certbot renew` timer; the
 * deploy hook (deploy/certbot/deploy-hook.sh) is stored with each certificate
 * so renewals keep the key readable by Nginx and reload it.
 *
 * Options: --webroot (default /var/www/acme), --live-dir (/etc/letsencrypt/live),
 * --deploy-hook (deploy/certbot/deploy-hook.sh), --state-file
 * (.data/domain-certs.json), --max (10 per run), --staging.
 */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { disconnectDb, systemDb } from "../src/server/db/clients";
import { checkRouting, isCertificateAllowed } from "../src/server/modules/domains/domain.service";

const BACKOFF_HOURS = 6;
const HOSTNAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

type State = { managed: string[]; failures: Record<string, string> };

function option(name: string, fallback: string): string;
function option(name: string): string | undefined;
function option(name: string, fallback?: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const flag = (name: string) => process.argv.includes(`--${name}`);
const out = (level: "info" | "warn" | "error", msg: string, data: Record<string, unknown> = {}) =>
  console[level === "info" ? "log" : level](JSON.stringify({ level, msg, ...data }));

const dryRun = flag("dry-run");
const email = option("email") ?? process.env.CERTBOT_EMAIL;
const webroot = option("webroot", "/var/www/acme");
const liveDir = option("live-dir", "/etc/letsencrypt/live");
const deployHook = path.resolve(option("deploy-hook", "deploy/certbot/deploy-hook.sh"));
const stateFile = path.resolve(option("state-file", ".data/domain-certs.json"));
const max = Math.max(1, Number(option("max", "10")) || 10);

function readState(): State {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile, "utf8")) as Partial<State>;
    return { managed: Array.isArray(raw.managed) ? raw.managed : [], failures: raw.failures ?? {} };
  } catch {
    return { managed: [], failures: {} };
  }
}

function writeState(state: State) {
  if (dryRun) return;
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

const hasCert = (host: string) => fs.existsSync(path.join(liveDir, host, "fullchain.pem"));

function certbot(args: string[]) {
  // execFile, no shell: hostnames are validated above and passed as arguments.
  execFileSync("certbot", args, { stdio: "inherit" });
}

async function main() {
  if (!email && !dryRun) throw new Error("--email (or CERTBOT_EMAIL) is required for the Let's Encrypt account");
  const state = readState();

  // systemDb: an operator script listing domains across tenants (hostnames only).
  const active = await systemDb().tenantDomain.findMany({
    where: { type: "CUSTOM", status: "ACTIVE", tenant: { status: "ACTIVE" } },
    select: { hostname: true },
    orderBy: { verifiedAt: "asc" },
  });
  const activeSet = new Set(active.map((d) => d.hostname));

  let attempts = 0;
  for (const { hostname } of active) {
    if (!HOSTNAME.test(hostname) || hasCert(hostname)) continue;
    const failedAt = state.failures[hostname];
    if (failedAt && Date.now() - Date.parse(failedAt) < BACKOFF_HOURS * 3_600_000) continue;
    if (attempts >= max) break;
    if (!(await isCertificateAllowed(hostname))) continue;
    const routing = await checkRouting(hostname);
    if (routing.configured && !routing.ok) {
      out("info", "domain_cert_skipped_dns", { hostname, found: routing.found });
      continue;
    }
    attempts++;
    const args = ["certonly", "--webroot", "-w", webroot, "-d", hostname, "--cert-name", hostname, "--non-interactive", "--agree-tos", "-m", email ?? "", "--deploy-hook", deployHook];
    if (flag("staging")) args.push("--staging");
    if (dryRun) {
      out("info", "domain_cert_would_issue", { hostname, command: ["certbot", ...args].join(" ") });
      continue;
    }
    try {
      certbot(args);
      delete state.failures[hostname];
      if (!state.managed.includes(hostname)) state.managed.push(hostname);
      out("info", "domain_cert_issued", { hostname });
    } catch (error) {
      state.failures[hostname] = new Date().toISOString();
      out("error", "domain_cert_failed", { hostname, error: error instanceof Error ? error.message : String(error) });
    }
  }

  if (flag("prune")) {
    // Only certificates this script issued; never the app or wildcard certificates.
    for (const hostname of [...state.managed]) {
      if (activeSet.has(hostname)) continue;
      if (dryRun) {
        out("info", "domain_cert_would_delete", { hostname });
        continue;
      }
      try {
        certbot(["delete", "--cert-name", hostname, "--non-interactive"]);
        state.managed = state.managed.filter((h) => h !== hostname);
        out("info", "domain_cert_deleted", { hostname });
      } catch (error) {
        out("error", "domain_cert_delete_failed", { hostname, error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  writeState(state);
  out("info", "domain_certs_done", { active: active.length, attempted: attempts, dryRun });
}

main()
  .catch((error) => {
    out("error", "domain_certs_failed", { error: error instanceof Error ? error.message : String(error) });
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
