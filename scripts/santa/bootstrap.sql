\set ON_ERROR_STOP on

-- Run once via psql as the cluster administrator, connected to the maintenance DB.
-- A name collision stops setup. Never adopt another deployment's roles or data.
DO $check$
BEGIN
  IF current_database() <> 'postgres'
      OR EXISTS (SELECT FROM pg_database WHERE datname = 'santa_2026')
      OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('santa_2026_app','santa_2026_import')) THEN
    RAISE EXCEPTION 'Check the maintenance database, existing event database and roles';
  END IF;
END
$check$;

CREATE DATABASE santa_2026 WITH TEMPLATE template0 ENCODING 'UTF8';
\connect santa_2026
BEGIN;
REVOKE ALL ON DATABASE santa_2026 FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE ROLE santa_2026_app NOLOGIN;
CREATE ROLE santa_2026_import NOLOGIN;
GRANT CONNECT ON DATABASE santa_2026 TO santa_2026_app, santa_2026_import;
GRANT USAGE ON SCHEMA public TO santa_2026_app, santa_2026_import;
SET LOCAL search_path TO public;
\ir stock.sql
ALTER TABLE public.santa_2026 ADD CONSTRAINT santa_2026_live_code
  CHECK (code ~ '^[0-9a-f]{32}$');
GRANT SELECT, UPDATE (owner_id, turns, item, complete, opened, attempts, spent, lease_until)
  ON public.santa_2026 TO santa_2026_app;
GRANT SELECT (kind, code, owner_id, complete, opened), INSERT (ticket, kind, code)
  ON public.santa_2026 TO santa_2026_import;
COMMIT;
