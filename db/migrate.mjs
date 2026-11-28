#!/usr/bin/env node
// Dependency-free migration runner (docs/DATA-OPS.md §1). Uses the app's pg —
// nothing new to install. Ledger lives in schema_migrations.
//
//   node db/migrate.mjs status              what's applied / pending
//   node db/migrate.mjs up                  apply pending migrations in order
//   node db/migrate.mjs check [--log]       exit 1 if anything is pending (for
//                                           scheduled jobs; --log also records a
//                                           failed row in ingestion_runs)
//   node db/migrate.mjs baseline --yes      mark all pending as applied WITHOUT
//                                           running them (fresh DBs built from the
//                                           full SCHEMA.sql already contain them).
//                                           Without --yes it only lists them.
//
// Connection: --url=… > DATABASE_URL (env var, or read directly from
// app/.env.production / app/.env.local if not already set -- this script
// runs standalone, outside Next's own .env.production loading) > local dev
// default.
// Files: db/migrations/NNN_description.sql (append-only, numbered), or --dir=….
//
// Runbook (the PR #4 lesson, systematized): migrations run against Neon BEFORE
// the code that needs them deploys. Every schema change lands in BOTH a
// migration file and docs/SCHEMA.sql.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../app/package.json", import.meta.url));
const { Client } = require("pg");

const args = process.argv.slice(2);
const cmd = args.find((a) => !a.startsWith("--")) ?? "status";
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const dir = opt("dir") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

// Real production failure (2026-08-26): despite this file's own doc comment
// above claiming "DATABASE_URL sourced from app/.env.production first",
// nothing here ever actually read that file -- this script runs standalone
// (not through Next's tooling, which loads .env.production for the app
// itself), so it silently fell through to the local-dev default even in
// production. Same env-file fallback close-and-notify-threads.mjs already
// uses for the identical reason (a systemd --user service/manual script
// invocation doesn't inherit an interactive shell's exported vars either).
// Audit 2026-11-28 (db L6/L11): the env files were looked up relative to the
// CURRENT directory, so running this from anywhere but the repo root silently
// used the local default; and the FIRST DATABASE_URL line won, while the shell
// wrappers take the LAST (a hand-edited file with an old value above the real
// one resolved differently per job). Both fixed: repo-root relative, last wins.
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
if (!process.env.DATABASE_URL) {
  for (const f of ["app/.env.production", "app/.env.local"]) {
    const full = path.join(repoRoot, f);
    if (!existsSync(full)) continue;
    const all = [...readFileSync(full, "utf8").matchAll(/^DATABASE_URL=(.*)$/gm)];
    if (all.length) {
      process.env.DATABASE_URL = all[all.length - 1][1].replace(/^["']|["']$/g, "");
      break;
    }
  }
}
// || not ?? on the final fallback -- an accidentally-exported-but-empty
// DATABASE_URL (hit live during this same incident, from a shell mistake)
// should fall through to the default too, not get used as a literally-empty
// connection string that fails with a confusing SASL error instead of a
// clear "connection refused" against the obvious local default.
const LOCAL_DEFAULT = "postgres://postgres:vr@localhost:5433/voteright";
const url = opt("url") || process.env.DATABASE_URL || LOCAL_DEFAULT;
if (url === LOCAL_DEFAULT && !opt("url")) {
  // Used to happen silently -- the wrong database is a worse failure than no database.
  console.error("migrate: no DATABASE_URL found (env, app/.env.production, app/.env.local); using the LOCAL DEV default on localhost:5433");
}

const NAME_RE = /^\d{3}_[\w-]+\.sql$/;
const files = readdirSync(dir).filter((f) => NAME_RE.test(f)).sort();
// A file that looks like a migration but does not match the naming rule was
// skipped without a word (e.g. "1000_x.sql", or a dot in the slug) and never ran.
const ignored = readdirSync(dir).filter((f) => f.endsWith(".sql") && !NAME_RE.test(f));
if (ignored.length) {
  console.error(`migrate: these .sql files do not match NNN_slug.sql and will NOT be applied: ${ignored.join(", ")}`);
  if (cmd === "up" || cmd === "check") process.exitCode = 1;
}

const client = new Client({ connectionString: url });
await client.connect();
try {
  await client.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       filename   TEXT PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       baseline   BOOLEAN NOT NULL DEFAULT FALSE
     )`,
  );
  const { rows } = await client.query(`SELECT filename FROM schema_migrations`);
  const applied = new Set(rows.map((r) => r.filename));
  const pending = files.filter((f) => !applied.has(f));

  if (cmd === "status") {
    console.log(`${files.length} migration(s) on disk · ${applied.size} in ledger · ${pending.length} pending`);
    for (const f of files) console.log(`  [${applied.has(f) ? "x" : " "}] ${f}`);
  } else if (cmd === "check") {
    if (pending.length) {
      console.error(`${pending.length} migration(s) pending: ${pending.join(", ")}`);
      if (args.includes("--log")) {
        await client.query(
          `INSERT INTO ingestion_runs (source, finished_at, status, rows_upserted, data_through, note)
           VALUES ('migrations-pending', now(), 'failed', 0, (now() AT TIME ZONE 'utc')::date, $1)`,
          [`${pending.length} migration(s) pending and NOT applied automatically: ${pending.join(", ")}. Deploy: pull, build, migrate, restart (docs/DEPLOY.md).`],
        ).catch((e) => console.error(`  could not log to ingestion_runs: ${e.message}`));
      }
      process.exitCode = 1;
    } else {
      console.log("no pending migrations");
      // A success row too, so an earlier "pending" failure clears from the
      // Data-freshness panel once the deploy has been finished.
      if (args.includes("--log")) {
        await client.query(
          `INSERT INTO ingestion_runs (source, finished_at, status, rows_upserted, data_through, note)
           VALUES ('migrations-pending', now(), 'succeeded', 0, (now() AT TIME ZONE 'utc')::date, 'no pending migrations')`,
        ).catch((e) => console.error(`  could not log to ingestion_runs: ${e.message}`));
      }
    }
  } else if (cmd === "baseline" && !args.includes("--yes")) {
    // Baseline marks migrations applied WITHOUT running them. On the wrong
    // database that silently skips real changes, so it now needs --yes.
    console.log(`baseline would mark ${pending.length} migration(s) applied WITHOUT running them:`);
    for (const f of pending) console.log(`  ${f}`);
    console.log("Nothing changed. Re-run with --yes if this database was just built from the current docs/SCHEMA.sql.");
  } else if (cmd === "baseline") {
    for (const f of pending) {
      await client.query(`INSERT INTO schema_migrations (filename, baseline) VALUES ($1, TRUE)`, [f]);
    }
    console.log(`baseline: marked ${pending.length} migration(s) applied without running`);
  } else if (cmd === "up") {
    let n = 0;
    for (const f of pending) {
      const sql = readFileSync(path.join(dir, f), "utf8");
      process.stdout.write(`applying ${f} … `);
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query(`INSERT INTO schema_migrations (filename) VALUES ($1)`, [f]);
        await client.query("COMMIT");
        console.log("ok");
        n++;
      } catch (e) {
        await client.query("ROLLBACK");
        console.log("FAILED");
        console.error(`  ${e.message}`);
        console.error(`  rolled back; ledger unchanged; later migrations not attempted.`);
        process.exitCode = 1;
        break;
      }
    }
    if (process.exitCode !== 1) console.log(n ? `applied ${n} migration(s)` : "nothing pending");
  } else {
    console.error(`unknown command: ${cmd} (use status | up | check | baseline)`);
    process.exitCode = 2;
  }
} finally {
  await client.end();
}
