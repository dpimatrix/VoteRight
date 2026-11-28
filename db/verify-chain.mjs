#!/usr/bin/env node
// Verifies the signed-action chain and every published checkpoint against it
// (audit 2026-11-28, db M2).
//
// The daily checkpoint publishes the chain head (seq, chain_hash, row_count)
// to the public repo as tamper evidence. But nothing ever CHECKED: the chain
// was never recomputed, and yesterday's published head was never compared
// with what the database says today. A rewrite of history would only be
// noticed if an outsider did that work by hand. This script does it:
//
//   1. Recomputes every row's chain_hash from (prev_hash | payload | signature)
//      and checks each row links to the row before it.
//   2. For every file in docs/audit-checkpoints/, checks that the row with
//      that seq still exists, still has that chain_hash, and that the number
//      of rows up to it is still the published row_count.
//
// Exit 0 = intact. Exit 1 = a mismatch (printed), which means history was
// changed after it was published, or a checkpoint file was altered.
// Anyone can run this against a database dump plus the public checkpoint
// files; it needs no secret.
//
// Usage: node db/verify-chain.mjs [--url=<postgres url>] [--checkpoints=<dir>]

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../app/package.json", import.meta.url));
const { Client } = require("pg");

const args = process.argv.slice(2);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
if (!process.env.DATABASE_URL) {
  for (const f of ["app/.env.production", "app/.env.local"]) {
    const full = join(repoRoot, f);
    if (!existsSync(full)) continue;
    const all = [...readFileSync(full, "utf8").matchAll(/^DATABASE_URL=(.*)$/gm)];
    if (all.length) { process.env.DATABASE_URL = all[all.length - 1][1].replace(/^["']|["']$/g, ""); break; }
  }
}
const url = args.find((a) => a.startsWith("--url="))?.slice(6) ?? process.env.DATABASE_URL ?? "postgres://postgres:vr@localhost:5433/voteright";
const cpDir = args.find((a) => a.startsWith("--checkpoints="))?.slice(14) ?? join(repoRoot, "docs", "audit-checkpoints");

// Must stay identical to chainHash() in app/src/lib/signing.ts.
const chainHash = (prev, payload, sig) => createHash("sha256").update(`${prev ?? ""}|${payload}|${sig}`).digest("base64url");

const client = new Client({ connectionString: url });
await client.connect();
const problems = [];
try {
  const { rows } = await client.query(
    `SELECT seq::text AS seq, canonical_payload, signature, prev_hash, chain_hash FROM signed_actions ORDER BY seq`,
  );
  let prev = null;
  const bySeq = new Map();
  rows.forEach((r, i) => {
    if ((r.prev_hash ?? null) !== prev) problems.push(`seq ${r.seq}: prev_hash does not link to the previous row`);
    const expected = chainHash(r.prev_hash, r.canonical_payload, r.signature);
    if (expected !== r.chain_hash) problems.push(`seq ${r.seq}: chain_hash does not match its own payload and signature`);
    prev = r.chain_hash;
    bySeq.set(r.seq, { hash: r.chain_hash, position: i + 1 });
  });

  const files = existsSync(cpDir) ? readdirSync(cpDir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
  for (const f of files) {
    let cp;
    try {
      cp = JSON.parse(readFileSync(join(cpDir, f), "utf8"));
    } catch {
      problems.push(`${f}: not readable JSON`);
      continue;
    }
    const row = bySeq.get(String(cp.seq));
    if (!row) problems.push(`${f}: published seq ${cp.seq} no longer exists in signed_actions`);
    else {
      if (row.hash !== cp.chain_hash) problems.push(`${f}: seq ${cp.seq} had chain_hash ${cp.chain_hash} when published, now ${row.hash}`);
      if (row.position !== Number(cp.row_count)) problems.push(`${f}: ${cp.row_count} rows existed up to seq ${cp.seq} when published, now ${row.position}`);
    }
  }
  if (problems.length) {
    console.error(`CHAIN VERIFICATION FAILED (${problems.length} problem(s)):`);
    for (const p of problems) console.error(`  - ${p}`);
  } else {
    console.log(`chain intact: ${rows.length} signed action(s), ${files.length} published checkpoint(s) all match`);
  }
} finally {
  await client.end();
}
process.exit(problems.length ? 1 : 0);
