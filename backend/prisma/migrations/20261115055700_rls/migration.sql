-- Tenant isolation: PostgreSQL Row-Level Security.
--
-- The application sets the tenant context per transaction only:
--   SELECT set_config('app.tenant_id', '<uuid>', true);   -- is_local = true
-- so a context can never leak across pooled connections. With no context the
-- helper returns NULL and every policy evaluates to false (no rows visible,
-- no rows writable).

CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;

-- Enable + FORCE RLS and install the isolation policy on every tenant-owned table.
-- Keep this list in sync with test/rls-coverage.int-spec.ts, which fails if any
-- table with a tenant_id column lacks RLS.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenant_domains', 'tenant_settings', 'roles', 'role_permissions', 'tenant_users', 'audit_logs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())',
      t);
  END LOOP;
END $$;

-- Least privilege for the runtime role (chit_app must already exist; see
-- infra/postgres/init/01-roles.sql). DML only - no DDL, no TRUNCATE.
GRANT USAGE ON SCHEMA public TO chit_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO chit_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO chit_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO chit_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO chit_app;
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public._prisma_migrations FROM chit_app;
  END IF;
END $$;
-- Audit trails are append-only for the application.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM chit_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE platform_audit_logs FROM chit_app;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM chit_app;

-- Tenant id of a record can never change.
CREATE OR REPLACE FUNCTION prevent_tenant_id_change() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'tenant_id is immutable on %', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenant_domains', 'tenant_settings', 'roles', 'role_permissions', 'tenant_users']
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_tenant_immutable BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION prevent_tenant_id_change()',
      t, t);
  END LOOP;
END $$;

-- Tenant resolution (runs before any tenant context exists). Returns only the
-- tenant of an ACTIVE + VERIFIED domain - never other domain rows.
CREATE OR REPLACE FUNCTION resolve_tenant_by_host(p_host text)
  RETURNS TABLE (tenant_id uuid, tenant_slug text, tenant_status text, domain_type text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
  SELECT t.id, t.tenant_slug::text, t.status::text, d.domain_type::text
  FROM tenant_domains d JOIN tenants t ON t.id = d.tenant_id
  WHERE d.domain = lower(p_host) AND d.is_active AND d.verification_status = 'VERIFIED'
$$;
REVOKE ALL ON FUNCTION resolve_tenant_by_host(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_tenant_by_host(text) TO chit_app;

-- Domains are globally unique; lets a tenant learn whether a hostname is taken
-- (by anyone) without seeing other tenants' rows.
CREATE OR REPLACE FUNCTION domain_is_taken(p_host text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$ SELECT EXISTS (SELECT 1 FROM tenant_domains WHERE domain = lower(p_host)) $$;
REVOKE ALL ON FUNCTION domain_is_taken(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION domain_is_taken(text) TO chit_app;

-- Super Admin access path: NOT a bypass. Super admins get aggregate usage
-- numbers only, through this narrowly scoped SECURITY DEFINER function. Any
-- future privileged access to tenant records must be added as an explicit,
-- audited function of this kind.
CREATE OR REPLACE FUNCTION platform_tenant_usage()
  RETURNS TABLE (tenant_id uuid, active_members bigint, total_members bigint, roles bigint, domains bigint)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
  SELECT t.id,
         (SELECT count(*) FROM tenant_users tu WHERE tu.tenant_id = t.id AND tu.status = 'ACTIVE'),
         (SELECT count(*) FROM tenant_users tu WHERE tu.tenant_id = t.id),
         (SELECT count(*) FROM roles r WHERE r.tenant_id = t.id),
         (SELECT count(*) FROM tenant_domains d WHERE d.tenant_id = t.id)
  FROM tenants t
$$;
REVOKE ALL ON FUNCTION platform_tenant_usage() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_tenant_usage() TO chit_app;
