-- Payment QR code customers scan to pay EMIs (stored in the database like logos).
CREATE TABLE "tenant_payment_qrs" (
    "tenant_id" UUID NOT NULL,
    "content" BYTEA NOT NULL,
    "mime_type" VARCHAR(32) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_payment_qrs_pkey" PRIMARY KEY ("tenant_id")
);

ALTER TABLE "tenant_payment_qrs" ADD CONSTRAINT "tenant_payment_qrs_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tenant_payment_qrs" ADD CONSTRAINT "tenant_payment_qrs_mime_type_check"
  CHECK ("mime_type" IN ('image/webp', 'image/png', 'image/jpeg'));
ALTER TABLE "tenant_payment_qrs" ADD CONSTRAINT "tenant_payment_qrs_byte_size_check"
  CHECK ("byte_size" > 0 AND "byte_size" <= 73728 AND "byte_size" = octet_length("content"));

ALTER TABLE "tenant_payment_qrs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_payment_qrs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenant_payment_qrs"
  USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE TRIGGER trg_tenant_payment_qrs_tenant_immutable BEFORE UPDATE ON "tenant_payment_qrs"
  FOR EACH ROW EXECUTE FUNCTION prevent_tenant_id_change();
