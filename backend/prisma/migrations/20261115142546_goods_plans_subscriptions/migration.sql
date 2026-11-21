-- CreateEnum
CREATE TYPE "DurationUnit" AS ENUM ('DAYS', 'WEEKS', 'MONTHS', 'YEARS');

-- CreateEnum
CREATE TYPE "InstallmentFrequency" AS ENUM ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "ScheduleType" AS ENUM ('FIXED_DATES', 'FROM_ENROLLMENT');

-- CreateEnum
CREATE TYPE "LateFeeType" AS ENUM ('NONE', 'FIXED_AMOUNT', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "LateFeeFrequency" AS ENUM ('ONE_TIME', 'PER_DAY', 'PER_WEEK', 'PER_MONTH');

-- CreateEnum
CREATE TYPE "MaturityBenefitType" AS ENUM ('GOODS_PACKAGE', 'FIXED_GOODS_VALUE', 'CUSTOM_BENEFIT');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PlanVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'SUSPENDED', 'DEFAULTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SubscriptionSource" AS ENUM ('CUSTOMER_PORTAL', 'STAFF');

-- CreateEnum
CREATE TYPE "InstallmentStatus" AS ENUM ('UPCOMING', 'DUE', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'WAIVED');

-- CreateTable
CREATE TABLE "goods_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "plan_name" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "category" VARCHAR(100),
    "status" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "published_version_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "goods_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "PlanVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "total_value" DECIMAL(12,2) NOT NULL,
    "duration_value" INTEGER NOT NULL,
    "duration_unit" "DurationUnit" NOT NULL,
    "installment_frequency" "InstallmentFrequency" NOT NULL,
    "installment_count" INTEGER NOT NULL,
    "default_installment_amount" DECIMAL(12,2) NOT NULL,
    "schedule_type" "ScheduleType" NOT NULL,
    "start_date" DATE,
    "enrollment_start_date" DATE,
    "enrollment_deadline" DATE,
    "grace_period_days" INTEGER NOT NULL DEFAULT 0,
    "late_fee_type" "LateFeeType" NOT NULL DEFAULT 'NONE',
    "late_fee_value" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "late_fee_frequency" "LateFeeFrequency" NOT NULL DEFAULT 'ONE_TIME',
    "late_fee_max_amount" DECIMAL(12,2),
    "allow_partial_payment" BOOLEAN NOT NULL DEFAULT false,
    "allow_advance_payment" BOOLEAN NOT NULL DEFAULT false,
    "maturity_benefit_type" "MaturityBenefitType" NOT NULL,
    "maturity_benefit_config" JSONB NOT NULL,
    "published_at" TIMESTAMPTZ(6),
    "published_by" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "plan_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_installment_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "plan_version_id" UUID NOT NULL,
    "installment_number" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "due_date" DATE,
    "due_date_rule" "DurationUnit",
    "due_date_offset" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_installment_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "plan_version_id" UUID NOT NULL,
    "product_id" UUID,
    "product_name_snapshot" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" VARCHAR(30) NOT NULL,
    "unit_value_snapshot" DECIMAL(12,2),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "subscription_number" VARCHAR(30) NOT NULL,
    "customer_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "plan_version_id" UUID NOT NULL,
    "status" "SubscriptionStatus" NOT NULL,
    "source" "SubscriptionSource" NOT NULL,
    "application_date" DATE NOT NULL,
    "start_date" DATE NOT NULL,
    "maturity_date" DATE NOT NULL,
    "activation_date" DATE,
    "completion_date" DATE,
    "status_reason" VARCHAR(500),
    "approved_by" UUID,
    "created_by" UUID,
    "idempotency_key" VARCHAR(100),
    "terms_accepted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_terms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "plan_version_id" UUID NOT NULL,
    "agreed_total_value" DECIMAL(12,2) NOT NULL,
    "agreed_duration_value" INTEGER NOT NULL,
    "agreed_duration_unit" "DurationUnit" NOT NULL,
    "agreed_installment_frequency" "InstallmentFrequency" NOT NULL,
    "agreed_installment_count" INTEGER NOT NULL,
    "terms_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "product_id" UUID,
    "product_name_snapshot" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit" VARCHAR(30) NOT NULL,
    "unit_value_snapshot" DECIMAL(12,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "installments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "installment_number" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "amount_due" DECIMAL(12,2) NOT NULL,
    "amount_paid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'UPCOMING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "installments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "goods_plans_tenant_id_status_idx" ON "goods_plans"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "goods_plans_tenant_id_id_key" ON "goods_plans"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_versions_tenant_id_id_key" ON "plan_versions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_versions_tenant_id_plan_id_id_key" ON "plan_versions"("tenant_id", "plan_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_versions_tenant_id_plan_id_version_number_key" ON "plan_versions"("tenant_id", "plan_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "plan_installment_rules_tenant_id_id_key" ON "plan_installment_rules"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "plan_installment_rules_plan_version_id_installment_number_key" ON "plan_installment_rules"("plan_version_id", "installment_number");

-- CreateIndex
CREATE UNIQUE INDEX "plan_items_tenant_id_id_key" ON "plan_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_status_idx" ON "subscriptions"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_application_date_idx" ON "subscriptions"("tenant_id", "application_date");

-- CreateIndex
CREATE INDEX "subscriptions_tenant_id_customer_id_idx" ON "subscriptions"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_tenant_id_id_key" ON "subscriptions"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_tenant_id_subscription_number_key" ON "subscriptions"("tenant_id", "subscription_number");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_tenant_id_idempotency_key_key" ON "subscriptions"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_terms_subscription_id_key" ON "subscription_terms"("subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_terms_tenant_id_id_key" ON "subscription_terms"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_terms_tenant_id_subscription_id_key" ON "subscription_terms"("tenant_id", "subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_items_tenant_id_id_key" ON "subscription_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "installments_tenant_id_due_date_idx" ON "installments"("tenant_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "installments_tenant_id_id_key" ON "installments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "installments_subscription_id_installment_number_key" ON "installments"("subscription_id", "installment_number");

-- AddForeignKey
ALTER TABLE "goods_plans" ADD CONSTRAINT "goods_plans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_plans" ADD CONSTRAINT "goods_plans_published_version_fkey" FOREIGN KEY ("tenant_id", "id", "published_version_id") REFERENCES "plan_versions"("tenant_id", "plan_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "plan_versions" ADD CONSTRAINT "plan_versions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_versions" ADD CONSTRAINT "plan_versions_tenant_id_plan_id_fkey" FOREIGN KEY ("tenant_id", "plan_id") REFERENCES "goods_plans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_installment_rules" ADD CONSTRAINT "plan_installment_rules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_installment_rules" ADD CONSTRAINT "plan_installment_rules_tenant_id_plan_version_id_fkey" FOREIGN KEY ("tenant_id", "plan_version_id") REFERENCES "plan_versions"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_items" ADD CONSTRAINT "plan_items_tenant_id_plan_version_id_fkey" FOREIGN KEY ("tenant_id", "plan_version_id") REFERENCES "plan_versions"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_plan_id_fkey" FOREIGN KEY ("tenant_id", "plan_id") REFERENCES "goods_plans"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_plan_id_plan_version_id_fkey" FOREIGN KEY ("tenant_id", "plan_id", "plan_version_id") REFERENCES "plan_versions"("tenant_id", "plan_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_terms" ADD CONSTRAINT "subscription_terms_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_terms" ADD CONSTRAINT "subscription_terms_tenant_id_subscription_id_fkey" FOREIGN KEY ("tenant_id", "subscription_id") REFERENCES "subscriptions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_terms" ADD CONSTRAINT "subscription_terms_tenant_id_plan_version_id_fkey" FOREIGN KEY ("tenant_id", "plan_version_id") REFERENCES "plan_versions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_items" ADD CONSTRAINT "subscription_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_items" ADD CONSTRAINT "subscription_items_tenant_id_subscription_id_fkey" FOREIGN KEY ("tenant_id", "subscription_id") REFERENCES "subscriptions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installments" ADD CONSTRAINT "installments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installments" ADD CONSTRAINT "installments_tenant_id_subscription_id_fkey" FOREIGN KEY ("tenant_id", "subscription_id") REFERENCES "subscriptions"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------- isolation

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['goods_plans', 'plan_versions', 'plan_installment_rules', 'plan_items',
                           'subscriptions', 'subscription_terms', 'subscription_items', 'installments']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())',
      t);
    EXECUTE format(
      'CREATE TRIGGER trg_%s_tenant_immutable BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION prevent_tenant_id_change()',
      t, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------- plan version immutability (spec 6.3)

-- A DRAFT version is freely editable. Once PUBLISHED, the only permitted change
-- is retiring it (status PUBLISHED -> RETIRED). RETIRED versions never change.
CREATE OR REPLACE FUNCTION guard_plan_version_update() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'DRAFT' THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at')
     OR NOT (OLD.status = 'PUBLISHED' AND NEW.status IN ('PUBLISHED', 'RETIRED')) THEN
    RAISE EXCEPTION 'Plan version % is %; published plan terms are immutable', OLD.version_number, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION guard_plan_version_delete() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Plan version % is %; it cannot be deleted', OLD.version_number, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;

CREATE TRIGGER trg_plan_versions_immutable BEFORE UPDATE ON plan_versions
  FOR EACH ROW EXECUTE FUNCTION guard_plan_version_update();
CREATE TRIGGER trg_plan_versions_no_delete BEFORE DELETE ON plan_versions
  FOR EACH ROW EXECUTE FUNCTION guard_plan_version_delete();

-- Installment rules and goods items can only change while their version is a DRAFT.
CREATE OR REPLACE FUNCTION guard_plan_child_change() RETURNS trigger
  LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
BEGIN
  SELECT status::text INTO v_status FROM plan_versions
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.plan_version_id ELSE NEW.plan_version_id END;
  -- v_status IS NULL while a draft version itself is being deleted (cascade).
  IF v_status IS NOT NULL AND v_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'The plan version is %; its % cannot change', v_status, TG_TABLE_NAME
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER trg_plan_installment_rules_draft_only BEFORE INSERT OR UPDATE OR DELETE ON plan_installment_rules
  FOR EACH ROW EXECUTE FUNCTION guard_plan_child_change();
CREATE TRIGGER trg_plan_items_draft_only BEFORE INSERT OR UPDATE OR DELETE ON plan_items
  FOR EACH ROW EXECUTE FUNCTION guard_plan_child_change();

-- ---------------------------------------------------------------- subscription snapshot immutability (spec 7.3)

REVOKE UPDATE, DELETE, TRUNCATE ON TABLE subscription_terms FROM chit_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE subscription_items FROM chit_app;
REVOKE DELETE, TRUNCATE ON TABLE subscriptions FROM chit_app;
REVOKE DELETE, TRUNCATE ON TABLE installments FROM chit_app;

-- The schedule of an installment never changes in place; corrections go
-- through installment adjustments (Phase 4) so history is preserved.
CREATE OR REPLACE FUNCTION guard_installment_schedule() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.due_date IS DISTINCT FROM OLD.due_date
     OR NEW.amount_due IS DISTINCT FROM OLD.amount_due
     OR NEW.installment_number IS DISTINCT FROM OLD.installment_number
     OR NEW.subscription_id IS DISTINCT FROM OLD.subscription_id THEN
    RAISE EXCEPTION 'Installment schedule fields are immutable; use an adjustment'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_installments_schedule_immutable BEFORE UPDATE ON installments
  FOR EACH ROW EXECUTE FUNCTION guard_installment_schedule();

-- Money is never negative.
ALTER TABLE plan_versions ADD CONSTRAINT plan_versions_amounts_nonnegative
  CHECK (total_value >= 0 AND default_installment_amount >= 0 AND late_fee_value >= 0 AND (late_fee_max_amount IS NULL OR late_fee_max_amount >= 0));
ALTER TABLE plan_versions ADD CONSTRAINT plan_versions_counts_positive
  CHECK (duration_value > 0 AND installment_count > 0 AND grace_period_days >= 0);
ALTER TABLE plan_installment_rules ADD CONSTRAINT plan_installment_rules_amount_nonnegative CHECK (amount >= 0);
ALTER TABLE installments ADD CONSTRAINT installments_amounts_valid CHECK (amount_due >= 0 AND amount_paid >= 0);
