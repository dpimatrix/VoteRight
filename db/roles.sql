-- OPTIONAL HARDENING: a least-privilege database role for the web app.
-- (audit 2026-11-28, db M1). NOT a migration -- it is not run automatically,
-- because it changes how the app connects and must be done together with an
-- edit of app/.env.production. Read this whole file first.
--
-- Today one role (`voteright`) owns every table and is used by the web app,
-- the migrations, the ingesters, the backup and the checkpoint job alike. A
-- SQL injection or code-execution bug in the web app could therefore drop
-- tables, rewrite the signed-action history, or read every secret. The audit
-- found no such bug -- this is defence in depth for the day one exists.
--
-- After this script:
--   voteright       keeps owning everything. Used ONLY for migrations and by
--                   the ops scripts (migrate.mjs, ingesters, backups).
--   voteright_app   what the running web app connects as. It can read and
--                   write rows, but it cannot change the schema, cannot touch
--                   the migration ledger, and cannot rewrite history tables.
--
-- How to apply (as the `voteright` owner role, in psql):
--   1. Pick a strong password and run, replacing CHANGE-ME:
--        \set app_password 'CHANGE-ME'
--        \i db/roles.sql
--   2. In app/.env.production keep the owner URL for the scripts under a new
--      name and point the app at the new role:
--        MIGRATIONS_DATABASE_URL=postgres://voteright:...@localhost/voteright   (the old DATABASE_URL)
--        DATABASE_URL=postgres://voteright_app:...@localhost/voteright
--      The shell wrappers and .mjs scripts read DATABASE_URL; run them with
--        DATABASE_URL="$MIGRATIONS_DATABASE_URL" node db/migrate.mjs up
--      or leave the scripts on the owner role by exporting it in their units.
--   3. Restart the app and run the smoke test.
--   4. Re-run this script after every migration that creates a table (the
--      ALTER DEFAULT PRIVILEGES below covers new tables created by
--      `voteright`, so normally nothing more is needed).
--
-- Whether CREATE ROLE is permitted depends on how the `voteright` role was
-- set up on the VPS (it needs CREATEROLE). If it is refused, ask whoever
-- administers PostgreSQL on the server to run step 1.

\if :{?app_password}
\else
  \echo 'Set the password first:  \\set app_password ''...''   then  \\i db/roles.sql'
  \quit
\endif

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'voteright_app') THEN
    CREATE ROLE voteright_app LOGIN;
  END IF;
END $$;
ALTER ROLE voteright_app PASSWORD :'app_password';

GRANT USAGE ON SCHEMA public TO voteright_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO voteright_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO voteright_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO voteright_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO voteright_app;

-- The app never needs the migration ledger.
REVOKE ALL ON schema_migrations FROM voteright_app;

-- History is append-only for the app at the PRIVILEGE level too (the triggers
-- from migration 117 are the first lock; this is the second). The one
-- sanctioned edit -- clearing a deleted user's network digest on their signed
-- actions -- needs UPDATE on that single column.
REVOKE UPDATE, DELETE ON promise_status_events, integrity_flag_status_events, commentator_status_events FROM voteright_app;
REVOKE UPDATE, DELETE ON signed_actions FROM voteright_app;
GRANT UPDATE (context_hash) ON signed_actions TO voteright_app;

-- No schema changes, ever.
REVOKE CREATE ON SCHEMA public FROM voteright_app;

\echo 'voteright_app is ready. Now update app/.env.production (see the header of this file) and restart the app.'
