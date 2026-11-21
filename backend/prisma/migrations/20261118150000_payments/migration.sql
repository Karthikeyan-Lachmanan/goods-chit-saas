-- Phase 5: manual payments. One payment pays exactly one installment (EMI).

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'REVERSED');

-- AlterTable
ALTER TABLE "tenant_settings" ADD COLUMN     "require_payment_verification" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "payment_number" VARCHAR(30) NOT NULL,
    "subscription_id" UUID NOT NULL,
    "installment_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "paid_on" DATE NOT NULL,
    "reference" VARCHAR(100),
    "notes" VARCHAR(500),
    "status" "PaymentStatus" NOT NULL,
    "recorded_by" UUID NOT NULL,
    "verified_by" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "closed_by" UUID,
    "closed_at" TIMESTAMPTZ(6),
    "closed_reason" VARCHAR(500),
    "idempotency_key" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payments_tenant_id_paid_on_idx" ON "payments"("tenant_id", "paid_on");

-- CreateIndex
CREATE INDEX "payments_tenant_id_status_idx" ON "payments"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "payments_tenant_id_subscription_id_idx" ON "payments"("tenant_id", "subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_id_key" ON "payments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_payment_number_key" ON "payments"("tenant_id", "payment_number");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_idempotency_key_key" ON "payments"("tenant_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_subscription_id_fkey" FOREIGN KEY ("tenant_id", "subscription_id") REFERENCES "subscriptions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_installment_id_fkey" FOREIGN KEY ("tenant_id", "installment_id") REFERENCES "installments"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------- integrity

ALTER TABLE payments ADD CONSTRAINT payments_amount_positive CHECK (amount > 0);

-- At most one live (pending or verified) payment per installment.
CREATE UNIQUE INDEX payments_one_live_per_installment ON payments (installment_id)
  WHERE status IN ('PENDING_VERIFICATION', 'VERIFIED');

-- Tenant isolation, like every tenant-owned table.
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON payments USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());

-- Money records are never deleted; mistakes are rejected or reversed.
REVOKE DELETE, TRUNCATE ON TABLE payments FROM chit_app;

-- What was paid never changes; only the status moves forward, with who/when/why.
CREATE OR REPLACE FUNCTION guard_payment_update() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.payment_number IS DISTINCT FROM OLD.payment_number
     OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id
     OR NEW.installment_id IS DISTINCT FROM OLD.installment_id
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.mode IS DISTINCT FROM OLD.mode
     OR NEW.paid_on IS DISTINCT FROM OLD.paid_on
     OR NEW.reference IS DISTINCT FROM OLD.reference
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Recorded payment details cannot change; reject or reverse the payment instead'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'PENDING_VERIFICATION' AND NEW.status IN ('VERIFIED', 'REJECTED'))
    OR (OLD.status = 'VERIFIED' AND NEW.status = 'REVERSED')
  ) THEN
    RAISE EXCEPTION 'Payment status cannot change from % to %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_payments_guard BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION guard_payment_update();
