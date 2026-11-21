-- Runs once when the Postgres volume is first initialised.
-- chit_owner (POSTGRES_USER) owns the schema and runs migrations.
-- chit_app is the runtime role: no superuser, no BYPASSRLS, DML only.

CREATE ROLE chit_app LOGIN PASSWORD 'chit_app_dev_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- Test database mirrors the dev database for integration tests.
CREATE DATABASE goodschit_test OWNER chit_owner;

GRANT CONNECT ON DATABASE goodschit TO chit_app;
GRANT CONNECT ON DATABASE goodschit_test TO chit_app;

\connect goodschit
GRANT USAGE ON SCHEMA public TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE chit_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE chit_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE chit_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO chit_app;

\connect goodschit_test
GRANT USAGE ON SCHEMA public TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE chit_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE chit_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO chit_app;
ALTER DEFAULT PRIVILEGES FOR ROLE chit_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO chit_app;
