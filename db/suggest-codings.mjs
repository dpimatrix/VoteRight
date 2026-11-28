#!/usr/bin/env node
// Model-suggested position coding (activates the schema's dormant
// coding_method='model_suggested' pathway — docs/CODING-STANDARDS.md governs
// every rule enforced below). Reads bill TITLES ONLY (no full text is in the
// ingested source), asks the model once per fully-uncoded bill whether it
// unambiguously answers one published axis, and if so drafts a position for
// every politician who voted on it. Every row lands with
// confirmed_by_human=FALSE — usable_for_scoring is a generated column, so no
// suggestion can score anyone before a human confirms it in /admin/coding.
//
// This script is deliberately NOT wired into the unattended weekly ingest
// cron: it spends real API budget and drafts claims about real people, so
// each run is a deliberate, owner-approved action (workflow_dispatch or
// local), never silent automation.
//
// Usage: node db/suggest-codings.mjs [--limit=20] [--dry-run] [--url=...] [--no-prefilter]
//
// Cost control: a ~540-bill run against every ingested bill found only ~9
// real matches (most bills are administrative and can never match any axis
// — "Vending Machine Service Contracts" has no possible connection to any
// of the six topics). Spending an API call to learn that is waste. A cheap
// keyword regex runs FIRST and rules out bills with no plausible connection
// to ANY axis topic before the LLM is ever called — the LLM's real job is
// judging disposition and rejecting false positives within the keyword-
// matched set (something a regex can't do), not finding candidates from
// scratch. --no-prefilter restores the exhaustive (expensive) behavior.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(new URL("../app/package.json", import.meta.url));
const { Client } = require("pg");

const args = process.argv.slice(2);
const opt = (name, dflt) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? dflt;
const limit = Number(opt("limit", "20"));
const dryRun = args.includes("--dry-run");
const noPrefilter = args.includes("--no-prefilter");

// One keyword group per published topic — same shape as the manual sweep
// that found the original hand-coded bills. Purely a cost gate: a title
// that matches NONE of these has no plausible connection to any axis, so
// asking the LLM about it can only ever produce a no-match at API cost.
// The LLM still makes every real judgment (which axis, disposition vs.
// topic, sign, magnitude) for anything that passes this filter — extend
// this list whenever a new topic_axes row is added, or coverage silently
// drops for the new topic.
const TOPIC_KEYWORDS = [
  /rent|housing|tenant|landlord|zoning|dwelling/i, // Housing affordability
  /\bbus\b|transit|ride on|pedestrian|vision zero|bicycle|parking|transportation|highway|infrastructure/i, // Transit & roads (extended for federal transit/infra bills, migration 106)
  /school|education|student|mcps|title i\b|special education|head start/i, // Public schools (extended for federal K-12 bills)
  /energy|climate|electri|decarbon|environment|tree|solar|emission|green bank|sustainab/i, // Climate & environment
  /police|policing|crime|gun|firearm|safety|public safety/i, // Public safety
  /\btax\b|taxation|revenue|\bfee\b|tax cut|tax credit|reconciliation/i, // Taxes & budget (extended for federal income-tax bills)
  // Federal-only topics with no county equivalent (migration 106, 2026-09-28):
  /immigra|border|asylum|refugee|\bvisa\b|deportation|\bdaca\b|citizenship/i, // Immigration
  /health.?care|medicaid|medicare|affordable care act|\baca\b|health insurance/i, // Health care
  /abortion|reproductive (health|rights|care)|planned parenthood/i, // Reproductive rights
  /defense authorization|\bndaa\b|\bmilitary\b|armed forces|national security|foreign aid|department of defense|\bpentagon\b/i, // Foreign policy & defense
];
const PLAUSIBLE_TOPIC = new RegExp(TOPIC_KEYWORDS.map((r) => r.source).join("|"), "i");
const url = opt("url", process.env.DATABASE_URL ?? "postgres://postgres:vr@localhost:5433/voteright");
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("ANTHROPIC_API_KEY is required.");
  process.exit(2);
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STANDARDS = readFileSync(path.join(HERE, "..", "docs", "CODING-STANDARDS.md"), "utf8");
const MODEL = "claude-haiku-4-5-20251001";

const client = new Client({ connectionString: url });
await client.connect();

async function askModel(billTitle, axes) {
  const axisList = axes.map((a) => `- key="${a.key}" topic="${a.topic}" question="${a.question}" (-2="${a.negative_pole}", +2="${a.positive_pole}")`).join("\n");
  const prompt = `You are drafting a DRAFT position coding for a civic-transparency platform, governed by these binding standards:

${STANDARDS}

You have ONLY the bill's title (no full text). Bill title: "${billTitle}"

Published axes:
${axisList}

Does this bill title name the EXACT policy one axis's question asks about, or is it a CLEAR ADJACENT match — meaning it answers the SAME DISPOSITION QUESTION the axis asks (e.g. "does the county move faster or slower on climate," "does the county's tax burden go up or down"), not merely a bill that happens to live in the same general policy area?

REJECT as no-match (this is the common failure mode — apply it strictly): bills that regulate HOW an existing program is administered (appeals processes, revenue allocation/routing, permit fees, deferral or eligibility mechanics) without changing the underlying rate, target, or level the axis asks about. A fee-appeals process is not evidence about the fee's direction. A tax CREDIT or DEFERRAL for one population is not evidence about the general rate posture the property-tax axis asks about — it changes who pays, not whether the county holds the line. Do not match on shared vocabulary (a bill about "energy" is not automatically about emissions TARGETS; a bill about "tax" is not automatically about the RATE).

CRITICAL — read the bill's action, not just its subject: if the title contains "Repeal," "Reversal," "Rescind," or similarly undoes an existing requirement, a YEA vote means LESS of whatever that requirement provided — reason step by step about what a yes vote actually accomplishes before choosing yea_value's sign. A yea on "Energy Efficiency — Repeal" opposes efficiency, so yea_value must be NEGATIVE on a climate axis whose positive pole is "keep or accelerate" — getting this backwards asserts the opposite of what the person actually did, which is the single worst error this tool can make.

Respond with ONLY a JSON object, no other text:

{"exact_match": true|false, "axis_key": "<key or null>", "yea_value": <-2..2 or null>, "subject": "<one clause naming the bill's actual subject, or null>"}

exact_match=true only if the title names the precise policy the axis's pole describes (e.g. title contains "Rent Stabilization" for a rent-cap axis). exact_match=false with a populated axis_key means a clear, disposition-level adjacent match — not a topic-level one. yea_value is what a YEA vote means on that axis (sign matters — verify against the repeal check above), using full magnitude (2) for your confidence in DIRECTION even if exact_match is false — the caller reduces adjacent-match magnitude to 1 automatically. When genuinely uncertain whether a match is disposition-level or merely topic-level, return no-match: {"exact_match": false, "axis_key": null, "yea_value": null, "subject": null}.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 300,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`anthropic ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = data.content?.[0]?.text ?? "{}";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  return JSON.parse(jsonMatch ? jsonMatch[0] : "{}");
}

try {
  // Per-jurisdiction axis eligibility, not one global list -- real gap
  // found live 2026-09-28, the moment the 8 federal axes actually
  // published: a NULL/nationwide axis is only real evidence from a vote
  // cast at the level of government that axis's own wording asks about
  // (every one of the 8 reads "should the federal government/Congress...")
  // -- not from anywhere the resident-facing "nationwide" label would
  // naively suggest. A Montgomery council bill should never even be ASKED
  // about a federal axis; it wastes an API call and risks the model
  // finding a spurious "adjacent" match. Mirrors axesForCoding()'s own
  // identical fix (app/src/lib/positions.ts, same date).
  const axesCache = new Map(); // jurisdictionId -> axes[]
  async function axesForJurisdiction(jurisdictionId) {
    if (axesCache.has(jurisdictionId)) return axesCache.get(jurisdictionId);
    const res = await client.query(
      `WITH RECURSIVE stack AS (
         SELECT ocd_id, parent_ocd_id FROM jurisdictions WHERE ocd_id = $1
         UNION ALL
         SELECT j.ocd_id, j.parent_ocd_id FROM jurisdictions j JOIN stack s ON j.ocd_id = s.parent_ocd_id
       )
       SELECT a.id, a.key, t.name AS topic, a.question, a.negative_pole, a.positive_pole
         FROM topic_axes a JOIN topics t ON t.id = a.topic_id
        WHERE a.status = 'published'
          AND (
            (a.jurisdiction_id IS NULL AND $1 = 'ocd-division/country:us')
            OR a.jurisdiction_id IN (SELECT ocd_id FROM stack)
          )`,
      [jurisdictionId],
    );
    axesCache.set(jurisdictionId, res.rows);
    return res.rows;
  }

  // Dynamic citation publisher, not a hardcoded county name -- same
  // "name the actual body" convention app/src/lib/positions.ts's own
  // createPositionFromVote() already uses. Real gap: this script now runs
  // across every ingested source (Montgomery, Congress, state
  // legislatures), and "Montgomery County legislative record" on a real
  // U.S. Representative's citation would be a wrong, publishable claim.
  const publisherCache = new Map(); // politicianId -> string
  async function publisherFor(politicianId) {
    if (publisherCache.has(politicianId)) return publisherCache.get(politicianId);
    const res = await client.query(
      `SELECT j.name FROM politicians p
         JOIN offices o ON o.id = p.current_office_id
         JOIN jurisdictions j ON j.ocd_id = o.jurisdiction_id
        WHERE p.id = $1`,
      [politicianId],
    );
    const publisher = res.rows[0]?.name ? `${res.rows[0].name} legislative record` : "Legislative record";
    publisherCache.set(politicianId, publisher);
    return publisher;
  }

  // Bills with votes, where NOT EVERY axis has already been checked/coded for
  // this bill (approximated: bill has at least one vote and no politician_positions
  // row cites its source_url yet — a fully-uncoded bill).
  const billsRes = await client.query(
    `SELECT DISTINCT v.bill_external_id, v.bill_title, v.source_url, v.jurisdiction_id
       FROM voting_records v
      -- Audit 2026-11-28 (db M8): only draft from a vote ON THE BILL ITSELF.
      -- A yea on a motion to table, recommit, invoke cloture, adopt a rule or
      -- amend is not a vote "for the bill", and drafting "Voted for Bill X"
      -- from it put a wrong claim about a real person in front of the
      -- reviewer. vote_question IS NULL covers sources that give no question
      -- (the county bill-vote feed, where every row is the bill vote) and
      -- rows ingested before the column existed.
      WHERE (v.vote_question IS NULL
             OR (v.vote_question ~* '(passage|on passage|third reading|final reading|conference report|concur|adopt(ion)? of the (bill|resolution)|suspend the rules and pass|\\[passage\\]|\\[bill-passage\\])'
                 AND v.vote_question !~* '(table|recommit|cloture|amend|\\[amendment\\]|\\[committee|motion to (proceed|reconsider|instruct|adjourn)|previous question|\\mrule\\M|point of order)'))
        AND NOT EXISTS (
        SELECT 1 FROM politician_positions pp JOIN citations c ON c.id = pp.citation_id
         WHERE c.url = v.source_url
      )
      ORDER BY v.bill_external_id
      LIMIT $1`,
    [limit],
  );

  console.log(`examining ${billsRes.rows.length} fully-uncoded bill(s) (limit ${limit}, model ${MODEL}, prefilter=${!noPrefilter}, dry-run=${dryRun})`);
  const startingCount = await client.query(
    `SELECT count(*)::int AS n FROM position_codings WHERE coding_method = 'model_suggested'`,
  );

  let suggested = 0;
  let skipped = 0;
  let excludedRepeal = 0;
  let excludedPrefilter = 0;
  let apiCalls = 0;
  // Defense in depth, not just prompt wording: sign-flip reasoning (does a YEA
  // on THIS bill mean more or less of the axis's positive pole?) is exactly
  // where a model got it backwards in testing. Rather than trust prompting
  // alone to get repeal/reversal bills right, exclude the whole class from
  // automated suggestion — a human codes these deliberately, as with 15-23.
  const REPEAL_PATTERN = /\b(repeal|rescind|reversal|revoke|reverse|undo|withdraw)\b/i;

  for (const bill of billsRes.rows) {
    if (REPEAL_PATTERN.test(bill.bill_title)) {
      excludedRepeal++;
      continue;
    }
    if (!noPrefilter && !PLAUSIBLE_TOPIC.test(bill.bill_title)) {
      excludedPrefilter++;
      continue;
    }
    const axes = await axesForJurisdiction(bill.jurisdiction_id);
    if (axes.length === 0) {
      // No published axis is even eligible at this bill's own level of
      // government (e.g. a state-legislature bill when no state-level
      // axis exists yet) -- asking the model would only ever produce a
      // no-match, at real API cost. Counted with the other prefilter
      // exclusions since it's the same kind of cost gate.
      excludedPrefilter++;
      continue;
    }
    const axisById = new Map(axes.map((a) => [a.key, a]));
    let draft;
    apiCalls++;
    try {
      draft = await askModel(bill.bill_title, axes);
    } catch (e) {
      console.error(`  ${bill.bill_external_id}: model call failed — ${e.message}`);
      skipped++;
      continue;
    }
    if (!draft.axis_key || draft.yea_value === null || !axisById.has(draft.axis_key)) {
      skipped++;
      continue;
    }
    const axis = axisById.get(draft.axis_key);
    // P2 enforced in code, not trusted from the model: non-exact match caps at magnitude 1.
    const magnitude = draft.exact_match ? Math.min(2, Math.abs(draft.yea_value)) : Math.min(1, Math.abs(draft.yea_value) || 1);
    const yeaValue = Math.sign(draft.yea_value || 1) * magnitude || magnitude;
    suggested++;
    console.log(`  ${bill.bill_external_id} → ${draft.axis_key} (yea=${yeaValue}, exact=${draft.exact_match}) — "${bill.bill_title}"`);

    if (dryRun) continue;

    const votes = await client.query(
      `SELECT politician_id, vote FROM voting_records WHERE bill_external_id = $1 AND vote IN ('yea','nay')`, // P3: an absence or abstention is never coded
      [bill.bill_external_id],
    );
    for (const v of votes.rows) {
      // P1: a nay-to-enact never mirrors full magnitude; it codes at −1 in the
      // opposing direction regardless of the yea value's own magnitude.
      const value = v.vote === "yea" ? yeaValue : Math.sign(-yeaValue) * Math.min(1, Math.abs(yeaValue));
      const subject = draft.subject ? `, on ${draft.subject}` : "";
      const adjacentNote = draft.exact_match ? "" : ` (adjacent to this axis's literal question, not a direct match)`;
      const statement = `${v.vote === "yea" ? "Voted for" : "Voted against"} Bill ${bill.bill_external_id}${subject}${adjacentNote}.`;

      const dup = await client.query(
        `SELECT 1 FROM politician_positions pp JOIN citations c ON c.id = pp.citation_id
          JOIN position_codings pc ON pc.position_id = pp.id
         WHERE pp.politician_id = $1 AND c.url = $2 AND pc.axis_id = $3`,
        [v.politician_id, bill.source_url, axis.id],
      );
      if (dup.rowCount) continue; // P4

      const cit = await client.query(
        // archive_url stays NULL until db/archive-pending.mjs really captures
        // the page (audit db M7) -- never a hand-built Wayback URL.
        `INSERT INTO citations (url, archive_url, title, publisher)
         VALUES ($1, NULL, $2, $3)
         RETURNING id`,
        [bill.source_url, `${bill.bill_external_id} · roll call · ${v.vote.toUpperCase()}`, await publisherFor(v.politician_id)],
      );
      const pos = await client.query(
        `INSERT INTO politician_positions (politician_id, topic_id, statement, source_type, citation_id)
         SELECT $1, topic_id, $2, 'voting_record_inferred', $3 FROM topic_axes WHERE id = $4
         RETURNING id`,
        [v.politician_id, statement, cit.rows[0].id, axis.id],
      );
      await client.query(
        `INSERT INTO position_codings (position_id, axis_id, value, coding_method, confirmed_by_human, coder_note)
         VALUES ($1, $2, $3, 'model_suggested', FALSE, $4)`,
        [pos.rows[0].id, axis.id, value, `Model-drafted (${MODEL}) from bill title only; exact_match=${draft.exact_match}. Awaiting human confirmation.`],
      );
    }
  }

  // Ground truth from the database, not an in-memory counter that a long run
  // full of API errors proved unreliable — this number is always trustworthy.
  const endingCount = await client.query(
    `SELECT count(*)::int AS n FROM position_codings WHERE coding_method = 'model_suggested'`,
  );
  const positionsCreated = endingCount.rows[0].n - startingCount.rows[0].n;

  console.log(
    `\ndone: ${apiCalls} API call(s) made, ${suggested} bill(s) matched an axis, ${skipped} skipped (no clear match after asking, or API error), ` +
      `${excludedPrefilter} excluded by keyword prefilter (never asked — no plausible axis connection), ` +
      `${excludedRepeal} excluded (repeal/reversal pattern — needs human coding, never auto-suggested), ` +
      `${positionsCreated} draft position(s) now in /admin/coding (verified against the database)${dryRun ? " [dry run — nothing written]" : ""}`,
  );
} finally {
  await client.end();
}
