-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "mobile_digits" VARCHAR(32);

-- AlterTable
ALTER TABLE "subscription_items" ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "customers_tenant_id_mobile_digits_idx" ON "customers"("tenant_id", "mobile_digits");

-- Keep a digits-only copy of the mobile number for search ("98765 43210",
-- "+91-98765-43210" and "9876543210" all match). Maintained here so every
-- write path (registration, staff edits, self-service) stays consistent.
CREATE OR REPLACE FUNCTION set_customer_mobile_digits() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  NEW.mobile_digits := NULLIF(regexp_replace(COALESCE(NEW.mobile_number, ''), '\D', '', 'g'), '');
  RETURN NEW;
END $$;

CREATE TRIGGER trg_customers_mobile_digits BEFORE INSERT OR UPDATE OF mobile_number ON customers
  FOR EACH ROW EXECUTE FUNCTION set_customer_mobile_digits();

UPDATE customers SET mobile_digits = NULLIF(regexp_replace(COALESCE(mobile_number, ''), '\D', '', 'g'), '');
