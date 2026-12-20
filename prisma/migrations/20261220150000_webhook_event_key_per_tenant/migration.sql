-- Webhook idempotency key is unique per tenant. With a global (provider,
-- event_key) key, RLS hides other tenants' rows from the pre-check, so an
-- event whose key happens to match another tenant's would be misreported
-- as a duplicate and never processed.

-- DropIndex
DROP INDEX "payment_webhook_events_provider_event_key_key";

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_tenant_id_provider_event_key_key" ON "payment_webhook_events"("tenant_id", "provider", "event_key");
