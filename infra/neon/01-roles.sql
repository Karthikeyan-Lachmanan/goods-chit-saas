-- Run ONCE in the Neon SQL Editor (database: neondb, role: neondb_owner),
-- BEFORE the first deploy. Replace the password first.
--
-- IMPORTANT: create chit_app with this SQL, NOT from the Neon console "Roles" page.
-- Console-created roles join neon_superuser, which bypasses row-level security
-- and would let one shop's queries see another shop's data.

CREATE ROLE chit_app LOGIN PASSWORD 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

GRANT CONNECT ON DATABASE neondb TO chit_app;
GRANT USAGE ON SCHEMA public TO chit_app;

-- Tables/sequences/functions created later by migrations (run as neondb_owner).
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO chit_app;

-- Check: must return  f | f | (no rows in the second query)
SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'chit_app';
SELECT r.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid
 WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = 'chit_app');
