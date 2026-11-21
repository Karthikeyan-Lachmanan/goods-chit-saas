-- CreateEnum
CREATE TYPE "CustomerStatus" AS ENUM ('PENDING_VERIFICATION', 'PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "RegistrationSource" AS ENUM ('CENTRAL_PORTAL', 'TENANT_SUBDOMAIN', 'CUSTOM_DOMAIN', 'STAFF');

-- CreateEnum
CREATE TYPE "ChallengeStatus" AS ENUM ('ACTIVE', 'VERIFIED', 'INVALIDATED', 'LOCKED');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "VerificationEvent" AS ENUM ('OTP_ISSUED', 'OTP_SENT', 'OTP_SEND_FAILED', 'OTP_VERIFIED', 'OTP_FAILED', 'OTP_EXPIRED', 'OTP_LOCKED', 'OTP_RATE_LIMITED', 'VERIFICATION_SKIPPED');

-- AlterTable
ALTER TABLE "auth_sessions" ADD COLUMN     "customer_id" UUID,
ALTER COLUMN "user_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "platform_password_resets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_password_resets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_number" VARCHAR(30) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "email_verified_at" TIMESTAMPTZ(6),
    "mobile_number" VARCHAR(32),
    "address" VARCHAR(500),
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "postal_code" VARCHAR(20),
    "status" "CustomerStatus" NOT NULL,
    "registration_source" "RegistrationSource" NOT NULL,
    "password_hash" TEXT,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "password_changed_at" TIMESTAMPTZ(6),
    "approved_at" TIMESTAMPTZ(6),
    "approved_by" UUID,
    "status_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_verification_challenges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "otp_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "verified_at" TIMESTAMPTZ(6),
    "status" "ChallengeStatus" NOT NULL DEFAULT 'ACTIVE',
    "delivery_status" "DeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_verification_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_verification_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID,
    "email" VARCHAR(320) NOT NULL,
    "event_type" "VerificationEvent" NOT NULL,
    "event_status" VARCHAR(20) NOT NULL,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_verification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_password_resets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_password_resets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_sequences" (
    "tenant_id" UUID NOT NULL,
    "sequence_name" VARCHAR(50) NOT NULL,
    "next_value" BIGINT NOT NULL,

    CONSTRAINT "tenant_sequences_pkey" PRIMARY KEY ("tenant_id","sequence_name")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_password_resets_token_hash_key" ON "platform_password_resets"("token_hash");

-- CreateIndex
CREATE INDEX "platform_password_resets_user_id_idx" ON "platform_password_resets"("user_id");

-- CreateIndex
CREATE INDEX "customers_tenant_id_status_idx" ON "customers"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "customers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_email_key" ON "customers"("tenant_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_customer_number_key" ON "customers"("tenant_id", "customer_number");

-- CreateIndex
CREATE INDEX "customer_verification_challenges_tenant_id_customer_id_stat_idx" ON "customer_verification_challenges"("tenant_id", "customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "customer_verification_challenges_tenant_id_id_key" ON "customer_verification_challenges"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "customer_verification_logs_tenant_id_email_event_type_creat_idx" ON "customer_verification_logs"("tenant_id", "email", "event_type", "created_at");

-- CreateIndex
CREATE INDEX "customer_verification_logs_tenant_id_ip_address_event_type__idx" ON "customer_verification_logs"("tenant_id", "ip_address", "event_type", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_verification_logs_tenant_id_id_key" ON "customer_verification_logs"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_password_resets_token_hash_key" ON "customer_password_resets"("token_hash");

-- CreateIndex
CREATE INDEX "customer_password_resets_tenant_id_customer_id_idx" ON "customer_password_resets"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_password_resets_tenant_id_id_key" ON "customer_password_resets"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "auth_sessions_customer_id_idx" ON "auth_sessions"("customer_id");

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_bound_tenant_id_customer_id_fkey" FOREIGN KEY ("bound_tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_password_resets" ADD CONSTRAINT "platform_password_resets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "platform_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_verification_challenges" ADD CONSTRAINT "customer_verification_challenges_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_verification_challenges" ADD CONSTRAINT "customer_verification_challenges_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_verification_logs" ADD CONSTRAINT "customer_verification_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_verification_logs" ADD CONSTRAINT "customer_verification_logs_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_password_resets" ADD CONSTRAINT "customer_password_resets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_password_resets" ADD CONSTRAINT "customer_password_resets_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_sequences" ADD CONSTRAINT "tenant_sequences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------- isolation & integrity

-- A session belongs to exactly one subject; customer sessions are always tenant-bound.
ALTER TABLE auth_sessions ADD CONSTRAINT auth_sessions_one_subject
  CHECK ((user_id IS NULL) <> (customer_id IS NULL));
ALTER TABLE auth_sessions ADD CONSTRAINT auth_sessions_customer_bound
  CHECK (customer_id IS NULL OR bound_tenant_id IS NOT NULL);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customers', 'customer_verification_challenges', 'customer_verification_logs', 'customer_password_resets', 'tenant_sequences']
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

-- Verification history is append-only for the application.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE customer_verification_logs FROM chit_app;
-- Customers are never hard-deleted (status changes only).
REVOKE DELETE, TRUNCATE ON TABLE customers FROM chit_app;
