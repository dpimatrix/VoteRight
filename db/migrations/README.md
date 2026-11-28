# Migrations

Numbered, append-only SQL files: `NNN_short-description.sql` (three digits, then a
`[\w-]+` slug). Applied in filename order by `node db/migrate.mjs up`, one transaction
per file, recorded in `schema_migrations`. A failed file rolls back, stops the run, and
leaves the ledger untouched.

Rules (docs/DATA-OPS.md §1):

1. **Every schema change lands twice**: as a migration here AND in `docs/SCHEMA.sql`
   (which stays the canonical full schema for fresh databases).
2. **Fresh databases** get the full `docs/SCHEMA.sql`, then
   `node db/migrate.mjs baseline --yes` to mark everything here as already-applied
   (without `--yes` it only lists what it would mark). CI does exactly this on every
   push and then runs the integration tests, so SCHEMA.sql can no longer drift into
   a file that does not build. **Reference data is not in SCHEMA.sql**: the states,
   counties, offices and officeholders were loaded by data migrations (059, 076,
   111-113 and others) and by the ingesters. A fresh database built this way has
   the full structure and the dev seed, not production's reference data -- to
   rebuild production, restore a backup (`db/backup/README.md`).
3. **Deployed databases (Neon)**: `node db/migrate.mjs up` runs BEFORE the code that
   needs the change deploys — at merge time, not after the 500s start.
4. Never edit or renumber a migration that has reached `main`; write a new one.
   (Migration 112 was edited in place once; 117 records that correction properly.)
5. **Migrations are a deploy step, never a scheduled one.** The weekly ingest job
   used to run `migrate.mjs up` by itself; it now only runs `migrate.mjs check`
   and refuses to ingest while anything is pending.
6. A migration that must correct an append-only history table can run
   `SET LOCAL voteright.allow_history_edit = 'on'` inside its own transaction
   (migration 117). Say why in the migration's header.
