#!/usr/bin/env node
// Captures a real Wayback Machine snapshot for citations that have none
// (audit 2026-11-28, web M2 / db M7).
//
// Until migration 117, several writers filled citations.archive_url with a
// hand-built URL without ever asking the Wayback Machine to save the page, and
// the site showed "archived" because the column was not NULL. Migration 117
// cleared those values. This job does the capture for real: it asks the
// Internet Archive to save each page and stores the timestamped snapshot URL
// it gets back. A page that cannot be captured stays NULL (and the site says
// so) and is tried again on the next run.
//
// Usage: node db/archive-pending.mjs [--limit=25] [--url=<postgres url>] [--dry-run]
//
// Polite by design: one request at a time, a pause between requests, newest
// citations first. Safe to run as often as wanted.

import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";

const require = createRequire(new URL("../app/package.json", import.meta.url));
const { Client } = require("pg");

const args = process.argv.slice(2);
const limit = Number(args.find((a) => a.startsWith("--limit="))?.slice(8) ?? 25);
const dryRun = args.includes("--dry-run");

if (!process.env.DATABASE_URL) {
  for (const f of ["app/.env.production", "app/.env.local"]) {
    if (!existsSync(f)) continue;
    // Last match wins, the same rule the shell wrappers' read_env_var uses.
    const all = [...readFileSync(f, "utf8").matchAll(/^DATABASE_URL=(.*)$/gm)];
    if (all.length) { process.env.DATABASE_URL = all[all.length - 1][1].replace(/^["']|["']$/g, ""); break; }
  }
}
const url = args.find((a) => a.startsWith("--url="))?.slice(6) ?? process.env.DATABASE_URL;
if (!url) {
  console.error("archive-pending: no DATABASE_URL (set it, or pass --url=)");
  process.exit(2);
}

const SNAPSHOT_RE = /^https:\/\/web\.archive\.org\/web\/\d{14}\//;

async function capture(target) {
  try {
    const res = await fetch(`https://web.archive.org/save/${target}`, {
      redirect: "follow",
      signal: AbortSignal.timeout(90_000),
      headers: { "User-Agent": "VoteRight-civic-archiver/1.0 (see repo dpimatrix/VoteRight)" },
    });
    return res.ok && SNAPSHOT_RE.test(res.url) ? res.url : null;
  } catch {
    return null;
  }
}

const client = new Client({ connectionString: url });
await client.connect();
let saved = 0;
let failed = 0;
let status = "succeeded";
let note = null;
try {
  const { rows } = await client.query(
    `SELECT id, url FROM citations
      WHERE archive_url IS NULL AND url ~ '^https?://'
        AND url !~ '\\.example(/|$)'            -- fictional seed sources
      ORDER BY retrieved_at DESC LIMIT $1`,
    [limit],
  );
  for (const r of rows) {
    if (dryRun) { console.log(`would capture ${r.url}`); continue; }
    const snap = await capture(r.url);
    if (snap) {
      await client.query(`UPDATE citations SET archive_url = $2 WHERE id = $1 AND archive_url IS NULL`, [r.id, snap]);
      saved++;
    } else {
      failed++;
    }
    await new Promise((res) => setTimeout(res, 6_000));
  }
  const left = await client.query(`SELECT count(*)::int AS n FROM citations WHERE archive_url IS NULL`);
  note = `captured ${saved}, could not capture ${failed}, ${left.rows[0].n} citation(s) still without a snapshot`;
  console.log(`archive-pending: ${note}`);
} catch (e) {
  status = "failed";
  note = `unexpected error: ${e.message}`;
  console.error(`archive-pending failed: ${e.message}`);
}
if (!dryRun) {
  try {
    await client.query(
      `INSERT INTO ingestion_runs (source, finished_at, status, rows_upserted, data_through, note)
       VALUES ('archive-pending', now(), $1, $2, (now() AT TIME ZONE 'utc')::date, $3)`,
      [status, saved, note],
    );
  } catch (e) {
    console.error(`archive-pending: could not log the run: ${e.message}`);
  }
}
await client.end();
process.exit(status === "succeeded" ? 0 : 1);
