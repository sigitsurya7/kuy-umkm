/**
 * PM2 process file (docs/deployment.md → "Production").
 *
 *   pm2 start ecosystem.config.cjs      # first start
 *   pm2 reload ecosystem.config.cjs     # zero-downtime reload after a deploy
 *   pm2 save && pm2 startup             # survive reboots
 *
 * Environment comes from .env in this directory (read by the app and the
 * worker themselves via @next/env and dotenv), not from this file: secrets
 * stay out of PM2's process list and `pm2 show`.
 */
const cwd = __dirname;
const logDir = process.env.UMKM_LOG_DIR || `${cwd}/logs`;

module.exports = {
  apps: [
    {
      name: "umkm-web",
      cwd,
      script: "node_modules/next/dist/bin/next",
      // Bound to loopback: only Nginx may reach it (it sets X-Real-IP, which
      // rate limiting trusts).
      args: "start --hostname 127.0.0.1 --port 3000",
      // Cluster mode works for correctness (sessions, rate limits and data live
      // in PostgreSQL), but the storefront cache is per process: after an edit,
      // other instances serve their copy until it expires (minutes). One
      // instance by default; raise UMKM_WEB_INSTANCES only with a shared cache
      // handler or if that staleness is acceptable (docs/website-engine.md).
      exec_mode: "cluster",
      instances: Number(process.env.UMKM_WEB_INSTANCES || 1),
      env: { NODE_ENV: "production" },
      max_memory_restart: "1G",
      kill_timeout: 10000,
      listen_timeout: 15000,
      out_file: `${logDir}/web.out.log`,
      error_file: `${logDir}/web.err.log`,
      merge_logs: true,
      time: true,
    },
    {
      name: "umkm-worker",
      cwd,
      // Same runtime as `npm run worker`. tsx is a devDependency: deploy with
      // `npm ci` (dev dependencies are needed for `next build` anyway).
      script: "node_modules/tsx/dist/cli.mjs",
      args: "--conditions=react-server scripts/worker.ts",
      // One instance is enough; more are safe (each job pass is idempotent and
      // row-locked) but only add load.
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production" },
      // The worker finishes its current pass on SIGINT/SIGTERM before exiting.
      kill_timeout: 30000,
      max_memory_restart: "512M",
      out_file: `${logDir}/worker.out.log`,
      error_file: `${logDir}/worker.err.log`,
      merge_logs: true,
      time: true,
    },
  ],
};
