-- Phase 7: custom-domain claims, worker heartbeats, tenant purge.

-- ─── Custom domains ─────────────────────────────────────────────────────────
-- A hostname was unique across all rows, so any tenant could block another's
-- real domain by registering it and never verifying. Now several tenants may
-- hold an unverified claim; only one row per hostname can be ACTIVE, and the
-- DNS TXT token (random per row) decides who verifies it.
DROP INDEX "tenant_domains_hostname_key";
CREATE UNIQUE INDEX "tenant_domains_tenant_id_hostname_key" ON "tenant_domains"("tenant_id", "hostname");
CREATE INDEX "tenant_domains_hostname_idx" ON "tenant_domains"("hostname");
CREATE UNIQUE INDEX "tenant_domains_active_hostname" ON "tenant_domains"("hostname") WHERE "status" = 'ACTIVE';

-- ─── Worker heartbeats (monitoring) ─────────────────────────────────────────
CREATE TABLE "worker_heartbeats" (
    "name" TEXT NOT NULL,
    "last_started_at" TIMESTAMPTZ(3) NOT NULL,
    "last_finished_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "last_result" JSONB NOT NULL DEFAULT '{}',
    CONSTRAINT "worker_heartbeats_pkey" PRIMARY KEY ("name")
);
-- Platform-level table: the RLS-bound app role never touches it.
REVOKE ALL ON "worker_heartbeats" FROM umkm_app;
GRANT SELECT, INSERT, UPDATE ON "worker_heartbeats" TO umkm_system;

-- ─── Tenant purge ───────────────────────────────────────────────────────────
-- History tables stay append-only for every role, except while a transaction
-- is purging exactly that tenant (src/server/modules/platform/purge.service.ts
-- sets app.purge_tenant_id with set_config(..., true), i.e. transaction-local).
-- UPDATE is never allowed. audit_logs keeps its own trigger: the platform
-- audit trail outlives the tenant.
CREATE OR REPLACE FUNCTION reject_row_mutation() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.purge_tenant_id', true) IS NOT NULL
     AND current_setting('app.purge_tenant_id', true) <> ''
     AND OLD.tenant_id::text = current_setting('app.purge_tenant_id', true) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
