-- Business logos live in the database: the free app host has no persistent disk.
CREATE TABLE "tenant_logos" (
    "tenant_id" UUID NOT NULL,
    "content" BYTEA NOT NULL,
    "mime_type" VARCHAR(32) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_logos_pkey" PRIMARY KEY ("tenant_id")
);

ALTER TABLE "tenant_logos" ADD CONSTRAINT "tenant_logos_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Raster images only (no SVG: it can carry script), and small.
ALTER TABLE "tenant_logos" ADD CONSTRAINT "tenant_logos_mime_type_check"
  CHECK ("mime_type" IN ('image/webp', 'image/png', 'image/jpeg'));
ALTER TABLE "tenant_logos" ADD CONSTRAINT "tenant_logos_byte_size_check"
  CHECK ("byte_size" > 0 AND "byte_size" <= 65536 AND "byte_size" = octet_length("content"));

ALTER TABLE "tenant_logos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_logos" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenant_logos"
  USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE TRIGGER trg_tenant_logos_tenant_immutable BEFORE UPDATE ON "tenant_logos"
  FOR EACH ROW EXECUTE FUNCTION prevent_tenant_id_change();
