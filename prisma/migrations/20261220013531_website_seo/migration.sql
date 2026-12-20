-- CreateTable
CREATE TABLE "websites" (
    "tenant_id" UUID NOT NULL,
    "template_key" TEXT NOT NULL,
    "template_version" TEXT NOT NULL,
    "draft" JSONB NOT NULL,
    "draft_updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_revision_id" UUID,
    "published_page_slugs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "llms_txt_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "websites_pkey" PRIMARY KEY ("tenant_id")
);

-- CreateTable
CREATE TABLE "website_revisions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "template_key" TEXT NOT NULL,
    "template_version" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "published_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "website_revisions_tenant_id_id_key" ON "website_revisions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "website_revisions_tenant_id_number_key" ON "website_revisions"("tenant_id", "number");

-- AddForeignKey
ALTER TABLE "websites" ADD CONSTRAINT "websites_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "websites" ADD CONSTRAINT "websites_tenant_id_published_revision_id_fkey" FOREIGN KEY ("tenant_id", "published_revision_id") REFERENCES "website_revisions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_revisions" ADD CONSTRAINT "website_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════
-- Tenant isolation + integrity (hand-written; see docs/tenant-isolation.md)
-- ═══════════════════════════════════════════════════════════════════════════

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['websites', 'website_revisions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I TO umkm_app USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id())',
      t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON "websites" TO umkm_app;
GRANT SELECT, INSERT ON "website_revisions" TO umkm_app;

-- Published revisions are history: never edited or removed (any role).
CREATE TRIGGER website_revisions_append_only
  BEFORE UPDATE OR DELETE ON "website_revisions"
  FOR EACH ROW EXECUTE FUNCTION reject_row_mutation();

ALTER TABLE "website_revisions" ADD CONSTRAINT "website_revisions_number_positive" CHECK ("number" > 0);
ALTER TABLE "websites" ADD CONSTRAINT "websites_template_version_semver"
  CHECK ("template_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$');
ALTER TABLE "website_revisions" ADD CONSTRAINT "website_revisions_template_version_semver"
  CHECK ("template_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$');
-- A website is "published" exactly when it points at a revision; the router
-- relies on published_page_slugs only in that state.
ALTER TABLE "websites" ADD CONSTRAINT "websites_unpublished_has_no_pages"
  CHECK ("published_revision_id" IS NOT NULL OR cardinality("published_page_slugs") = 0);
