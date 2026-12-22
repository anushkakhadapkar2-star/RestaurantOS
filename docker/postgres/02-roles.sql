-- ============================================================================
-- RestaurantOS — PostgreSQL 17 Role, Schema & Default Privilege Bootstrap
-- ============================================================================
-- Executed during database initialization (and safe to re-run idempotently).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'restaurantos_migrator') THEN
    CREATE ROLE restaurantos_migrator
      LOGIN PASSWORD 'migrator_local_dev_pw'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'restaurantos_internal_fn') THEN
    CREATE ROLE restaurantos_internal_fn
      NOLOGIN NOINHERIT
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'restaurantos_app') THEN
    CREATE ROLE restaurantos_app
      LOGIN PASSWORD 'app_local_dev_pw'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'restaurantos_worker') THEN
    CREATE ROLE restaurantos_worker
      LOGIN PASSWORD 'worker_local_dev_pw'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'restaurantos_platform') THEN
    CREATE ROLE restaurantos_platform
      LOGIN PASSWORD 'platform_local_dev_pw'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
  END IF;
END $$;

-- Migrator may SET ROLE to restaurantos_internal_fn solely during DDL ownership transfer
-- and NEVER passively inherits BYPASSRLS.
GRANT restaurantos_internal_fn TO restaurantos_migrator WITH INHERIT FALSE, SET TRUE;

-- Explicitly forbid runtime roles from inheriting or switching to privileged roles.
-- (Note: PostgreSQL does not support role membership for PUBLIC itself.)
REVOKE restaurantos_internal_fn FROM restaurantos_app, restaurantos_worker, restaurantos_platform;
REVOKE restaurantos_migrator    FROM restaurantos_app, restaurantos_worker, restaurantos_platform;

-- Transfer public schema ownership / create grants cleanly to migrator for Drizzle migrations
GRANT CREATE ON DATABASE restaurantos TO restaurantos_migrator;
ALTER SCHEMA public OWNER TO restaurantos_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO restaurantos_migrator;

-- Dedicated internal schemas owned by migrator
CREATE SCHEMA IF NOT EXISTS drizzle            AUTHORIZATION restaurantos_migrator;
CREATE SCHEMA IF NOT EXISTS internal_worker    AUTHORIZATION restaurantos_migrator;
CREATE SCHEMA IF NOT EXISTS internal_directory AUTHORIZATION restaurantos_migrator;
CREATE SCHEMA IF NOT EXISTS internal_platform  AUTHORIZATION restaurantos_migrator;

-- Lock down schema privileges
REVOKE ALL ON SCHEMA public, drizzle, internal_worker, internal_directory, internal_platform
  FROM PUBLIC, restaurantos_internal_fn, restaurantos_app, restaurantos_worker, restaurantos_platform;

REVOKE CREATE ON SCHEMA public, drizzle, internal_worker, internal_directory, internal_platform
  FROM PUBLIC, restaurantos_internal_fn, restaurantos_app, restaurantos_worker, restaurantos_platform;

-- Runtime USAGE grants (public USAGE for internal_fn, app, worker, platform; internal_* scoped by consumer)
GRANT USAGE ON SCHEMA public             TO restaurantos_internal_fn, restaurantos_app, restaurantos_worker, restaurantos_platform;
GRANT USAGE ON SCHEMA internal_directory TO restaurantos_app, restaurantos_worker, restaurantos_platform;
GRANT USAGE ON SCHEMA internal_worker    TO restaurantos_worker;
GRANT USAGE ON SCHEMA internal_platform  TO restaurantos_platform;

-- Default privileges for ALL future objects created by restaurantos_migrator
ALTER DEFAULT PRIVILEGES FOR ROLE restaurantos_migrator
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE restaurantos_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO restaurantos_app;

ALTER DEFAULT PRIVILEGES FOR ROLE restaurantos_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO restaurantos_app;

ALTER DEFAULT PRIVILEGES FOR ROLE restaurantos_migrator IN SCHEMA internal_worker
  REVOKE ALL ON TABLES FROM PUBLIC, restaurantos_app, restaurantos_worker, restaurantos_platform;

ALTER DEFAULT PRIVILEGES FOR ROLE restaurantos_migrator IN SCHEMA internal_directory
  REVOKE ALL ON TABLES FROM PUBLIC, restaurantos_app, restaurantos_worker, restaurantos_platform;

ALTER DEFAULT PRIVILEGES FOR ROLE restaurantos_migrator IN SCHEMA internal_platform
  REVOKE ALL ON TABLES FROM PUBLIC, restaurantos_app, restaurantos_worker, restaurantos_platform;

ALTER DEFAULT PRIVILEGES FOR ROLE restaurantos_migrator IN SCHEMA drizzle
  REVOKE ALL ON TABLES FROM PUBLIC, restaurantos_internal_fn, restaurantos_app, restaurantos_worker, restaurantos_platform;
