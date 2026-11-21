-- When on, a plan application from an ACTIVE customer (self sign-up) is active
-- immediately instead of waiting for staff approval. Off by default.
ALTER TABLE tenant_settings ADD COLUMN auto_approve_applications BOOLEAN NOT NULL DEFAULT false;
