# VoteRight — Real Data Operations Plan

Status: v0.1 — plan, not yet built · 2026-07-18
Scope: replace the fictional pilot seed with real Montgomery County data, without ever
mixing the two in production, and without weakening a single §2.3 guardrail on the way.
This document decides sources, order, and rules; each phase below ships as its own PR.

## 0. The one rule that governs everything else

**The production database never mixes real and fictional people.** The moment the first
real politician row lands in Neon, every fictional politician, position, promise, flag,
debate, and mandate must already be gone from that database. Fictional data remains the
*development* seed (`db/seed.sql`) forever — it is good test scaffolding — but production
transitions in one cutover, not gradually. Until cutover, the deployed site keeps its
"fictional by design" posture; after cutover, every claim on the site is about a real
person and must carry its citation.

## 1. Prerequisite: migration tooling (D0)

The manual-Neon-apply step we've been doing at merge time is fine for one table and fatal
for data ops. Before any real data:

- `db/migrations/NNN_description.sql` — plain SQL files, numbered, append-only.
- A ~50-line runner (`db/migrate.mjs`, node-postgres only, no new dependencies) that
  records applied migrations in a `schema_migrations` table and applies pending ones in
  order, transactionally where possible.
- `docs/SCHEMA.sql` stays as the *canonical full schema* for fresh databases; each change
  now lands in BOTH a migration file and SCHEMA.sql. CI builds a database from
  SCHEMA.sql + the dev seed on every push and runs the integration tests against it
  (the `database` job, added 2026-11-28 after an audit found the file could no longer
  build a database at all).
- Runbook: migrations run against Neon **before** the code that needs them deploys
  (the PR #4 lesson, systematized).

## 2. Source inventory (all official or first-party; §2.6: never the purchased voter file)

| Data | Source | Access | Notes |
|---|---|---|---|
| Officeholders & terms | Montgomery County Council / County Executive official rosters | Scrape + manual confirm | Small, slow-changing; every `office_terms` row cites the official roster page (archived) |
| 2026 candidates & filings | Maryland State Board of Elections certified candidate lists | Published lists (CSV/HTML) | Primary results are certified — the general-election field for County Executive and Council is now a knowable fact; re-verify list state at build time |
| Council votes & bills | Montgomery County Legistar (Granicus) | Public web API | Feeds `voting_records` (UNIQUE(politician, bill) makes ingestion idempotent); every row keeps its Legistar source URL |
| Campaign finance / independent expenditures | MDCRIS (Maryland Campaign Reporting Information System) | Public search/exports | Feeds `independent_expenditures`; the filing itself is the citation (already NOT NULL in schema) |
| Registered voter counts | SBE monthly registration reports | Published PDFs/CSV | Refreshes `jurisdictions.registered_voter_count` — the mandate turnout denominator; record `as_of` |
| Candidate positions | Campaign sites, VoteRight questionnaire, public debate/forum transcripts | Human pipeline | NEVER auto-published: `position_codings.usable_for_scoring` already gates on human confirmation at the schema level; the admin coding queue is the built tool |
| Endorsements | Endorsing organizations' own announcements | Manual + citation | Same discipline as positions |
| Promises | Campaign materials (archived at capture) | Human pipeline | Mostly post-election work; origin citation required by workflow |
| Federal officials (later) | Congress.gov API | API key (free) | ProPublica Congress API is retired (verified earlier) — Congress.gov only |
| State legislators (later) | Maryland General Assembly site / OpenStates | API/scrape | Out of pilot scope until county loop is proven |

Standing rules: every ingested fact carries `source_url`/citation; §2.3-sensitive surfaces
(integrity flags, promise status changes) additionally require an **archived copy**
(Wayback capture at ingestion — the `archive_url` column is already there; D2 adds the
actual capture call).

## 3. Build order

| Phase | What | Risk | Ships when |
|---|---|---|---|
| **D0** | Migration tooling (§1) + prod-seed split: `db/seed.sql` (fictional, dev) vs `db/seed.prod.sql` (structural only: jurisdictions, offices, topics, axes, cycles, races, pathways, commentator rules — no people) | None | Immediately |
| **D1** | **Cutover + real roster.** Wipe fictional people from Neon; ingest real officeholders (`politicians`, `office_terms`) and the certified 2026 candidate field (`candidacies`) from SBE lists, each row cited | Low — pure public record | After D0 |
| **D2** | **Voting records.** Legistar ingester (idempotent, incremental) + Wayback capture utility; positions of type `voting_record_inferred` enter the coding queue (human confirms before scoring) | Low-medium | After D1 |
| **D3** | **Money + endorsements.** MDCRIS independent expenditures; endorsements as announced. *Source decision (2026-07-19): MDCRIS's public viewer is a JS shell with session-bound export XHR — at county IE volume (a handful of filings per cycle), D3 ships as admin-curated entry with a mandatory filing citation per row; bulk automation is a documented seam (SBE bulk-data request, or the MDCRIS XHR endpoints when volume warrants)* | Low — filings are the citation | Parallel with D2 ✔ shipped |
| **D4** | **Positions + scoring goes live.** VoteRight questionnaire sent to every certified candidate (same instrument to all — §2.3 fairness); campaign-site/transcript capture; staff coding via the built queue. Matches display only when a candidate clears SCORING.md's 50% coverage gate; the bias-audit program (SCORING.md) starts its clock here | Medium | After counsel reviews methodology (item 11) |
| **D5** | **Promises & integrity flags on real people.** Only after counsel signs off on the dispute/right-of-reply workflow (COUNSEL-REVIEW category B) and the reply-window ops are staffed (that's you, at pilot scale) | Highest | Counsel-gated |

Address validation (the /verify production seam) rides with D1: server-side Census Bureau
geocoder call at submit, replacing the dev city-matcher — same contract, real boundaries.

## 4. What cutover does to the built features

- **Debates/referenda/mandates/campaigns:** structural seed keeps topics and axes; real
  proposals start from zero. The seeded fictional debate content does not migrate.
- **Verification tiers:** unchanged; real launch keeps self-attested + format/geocode
  (§2.6 — still never matched against any voter file).
- **Commentary (§8.2):** rule-based inclusion can begin counting real local commentators
  (the Phase 2b ingestion remains unbuilt; D3-adjacent if wanted).
- **The prototype artifact and dev environment stay fictional** — they are design
  surfaces, labeled as such.

## 5. Owner decisions needed before D1 (the cutover)

1. ~~**Office scope at launch:** County Executive + County Council only~~ **DECIDED
   OTHERWISE (owner, 2026-07-21): scope is all elected political seats in the county** —
   Executive, Council (At-Large + Districts 1–7), Sheriff, State's Attorney, Register of
   Wills, Circuit Court Judges, and Board of Education (At-Large + Districts). Built in
   the D1-follow-on "full county scope" pass: real 2026 general-election fields for every
   office with a 2026 election, each candidate/officeholder individually cited. Board of
   Education Districts 2 and 4 are not up in 2026 (staggered terms) and their current
   holders are not yet researched — a known, honest gap, not an oversight.
2. **Questionnaire timing (D4):** sending it to real campaigns is VoteRight's first
   outward-facing act toward the people it scores — counsel should see the instrument
   first (added as item 15 to the counsel checklist).
3. **Public-launch posture:** Vercel protection stays ON through D1–D3 shakedown; the
   §13/DEPLOY.md gate table governs when the URL is promoted.
4. **Operator capacity:** D5's right-of-reply windows create real response-time
   obligations on a real person's reputation — one operator must be able to meet them, or
   D5 waits.

## 6. Ingestion scheduling (decided)

**Superseded by the self-hosted VPS move (DEPLOY.md, 2026-07-29)**: GitHub Actions can no
longer reach Postgres directly — it's local to the VPS, not a publicly reachable Neon
instance, same reasoning DEPLOY.md gives for the audit-checkpoint cron running on the VPS
itself rather than in CI. Most ingest scripts are still run manually on the VPS (`node
db/ingest/...`, `DATABASE_URL` sourced from `app/.env.production`) — a per-script
`cron`/systemd timer is the natural next step for any source that's proven safe to run
unattended.

**`congress.mjs` and `openstates-legislature.mjs` specifically are the first to make that
jump (2026-08-15)**: both now correctly retire a departed officeholder (clear
`current_office_id`, close out their `office_terms` row) when a re-run's live roster no
longer includes them — before that fix, a recurring unattended run would have kept adding
new officeholders without ever retiring old ones, silently accumulating incorrect "current"
data instead of staying safe to schedule. `db/ingest/roster-refresh.sh` wraps both into one
monthly job, triggered by a `systemd --user` timer (`roster-refresh.timer`/`.service` in the
same directory) — the same mechanism the app itself already runs under (DEPLOY.md), not
cron; the existing audit-checkpoint job predates this and stays on cron, no need to migrate
it. See the setup steps in `roster-refresh.sh`'s own header comment — a one-time,
self-serve VPS step (API key placement, `systemctl --user enable --now`) this doc doesn't
duplicate.

**Real gap found and closed (2026-09-29)**: every nationwide-scope vote/candidate-filing
ingester built 2026-09-22 through 2026-09-28 (`congress-votes.mjs`, `senate-votes.mjs`,
`state-legislature-votes.mjs`, `md-general-candidates.mjs`, `va-federal-candidates.mjs`)
had zero scheduling — each had only ever been run by hand, once. `db/ingest/nationwide-
ingest-and-log.sh` wraps all five into one weekly job (same `systemd --user` timer
mechanism as `roster-refresh.sh`, same setup steps, same `read_env_var()` credential-
sourcing pattern reused verbatim to avoid re-hitting the two real bugs that pattern already
fixed once). Weekly matches `INGESTION_CADENCE_DAYS`'s existing 7-day entries for the three
vote sources; the candidate-filing ingesters are cheap/idempotent enough to just ride along
on the same schedule rather than needing their own. The original cadence table below still
describes the right *frequency* per source, just not the *mechanism* everywhere yet:

| Source | Cadence | Why |
|---|---|---|
| Legistar votes | Weekly (after session day) | The Council votes on session days, not continuously |
| MDCRIS filings | Weekly → **daily inside the 30 days before an election** | Filing deadlines are lumpy; 48-hour notices cluster pre-election |
| SBE candidate list | Weekly diff | Withdrawals are rare events |
| SBE registration counts · roster diff | Monthly | Slow-moving |

Three rules that outrank frequency:

1. **Idempotent by construction** — re-running any ingest is always safe (the schema's
   UNIQUE constraints make duplicates impossible), so missed or doubled runs are non-events.
2. **Ingestion is never publication** — scheduled jobs may write *facts with citations*
   (votes, filings); anything interpretive lands in the human coding queue. No cron ever
   auto-publishes a §2.3-sensitive claim about a real person.
3. **Show staleness honestly** — an `ingestion_runs` ledger (source, run time, rows,
   status) drives an admin freshness panel and voter-facing "data current through {date}"
   stamps. Built in D2 alongside the first ingester.

## 7. The scaling shape differs by data type (owner Q&A, 2026-07-20)

Prompted by hand-entering a real MDCRIS filing: the committee's legal name ("Affordable
Maryland") didn't match press shorthand ("Affordable Maryland PAC"), the filing had to be
found by a human, and two of the six people it named weren't in VoteRight's roster yet.
The reaction — "we can't possibly do this for thousands of counties" — is correct about
the *labor*, but conflates three data types that scale along genuinely different axes.
Getting this right matters for every future jurisdiction-expansion decision, so it's
recorded here rather than re-derived each time:

| Data type | Scaling unit | Why | Automates? |
|---|---|---|---|
| Votes / bills | Per **legislative body** — thousands (every county, city, and town council, plus state legislatures and Congress) | Each body publishes (or doesn't) its own records | **Yes**, where a clean source exists — proven by D2. OpenStates normalizes all 50 state legislatures behind one API (the next highest-leverage integration); Congress.gov covers federal; Legistar-pattern municipalities are individually adapter-able. Genuinely uncovered bodies stay "Not yet tracked," honestly, same as an unscored ballot seat today. |
| Independent expenditures / campaign finance | Per **state** — fewer than 50 systems, because in the US this is regulated at the state level, not the county level. MDCRIS is Maryland's statewide system; it covers every race in the state, not just Montgomery County's | Even where a state has a searchable database, it is rarely a clean API (D3 already found MDCRIS to be a session-bound JS viewer, not machine-readable at any volume) | **No, not really, at any scale.** A ~50-state problem is far smaller than the "thousands" framing suggests, but it doesn't shrink further — matching a committee's press name to its legal filer name and confirming named people are real filers is an act of judgment, not a parsing problem. This stays admin-curated in every state, forever. |
| Endorsements | Per **organization** — unbounded, and permanently manual | There is no government filing system for "who endorsed whom" anywhere, ever — an endorsement is just an organization's own announcement | **Never.** This is not a scaling problem to solve; it is a standing editorial-operations problem. |

**The operating conclusion:** don't try to make campaign-finance or endorsement tracking
mirror vote-ingestion's automation model — they are not the same shape of problem, and
forcing them into a "scrape more sources" plan produces a brittle scraper for a data type
that resists it (already tried and rejected for MDCRIS in D3 §3). The way real
organizations do this at national scale (OpenSecrets, FollowTheMoney, Ballotpedia) is a
**distributed network of local researchers/stringers**, not a bigger integration surface.
The labor scales with *how many competitive races are covered*, not with jurisdiction
count — a genuinely bounded, staffing problem, not an engineering one. When VoteRight
expands beyond Montgomery County, budget people-hours for money/endorsements per new
*state* covered; budget engineering-hours for votes/bills per new *data source* covered.
These are different roadmaps and should never be planned as though they were the same one.

## 8. Standing cadences once live

**Superseded by `docs/OPERATIONS-CALENDAR.md` (2026-10-03)** — that doc covers
this table's own cadences plus every other recurring job/admin-review task
this project now has (backups, moderation, disputes, privacy, etc.), verified
directly against what's actually scheduled. This table stays here as the
data-ops-specific detail it links back to; update both if either changes.

| When | What |
|---|---|
| Per §6 schedule | Automated ingestion (GitHub Actions) |
| Monthly | Review ingestion_runs for silent failures; roster diff check |
| Per SCORING.md | Bias-audit sampling + acceptance gates |
| Per COUNSEL-REVIEW | Post-launch legal cadences already tabled there |

## 8. Coverage-expansion checklist — run this every time, not just once

**The real gap this closes**: D6 (2026-08-11–14) put real politicians, offices,
and ballot data in front of nationwide users — but nobody re-checked whether
every *evidence-dependent* subsystem that used to work fine at Montgomery-
County scale would still work for someone in Ohio. It didn't. Found live
2026-09-22: the vote → position-coding queue only ever listed Montgomery
County councilmembers, because `voting_records` (what the queue's own query
joins against) had only ever been fed by Montgomery's own ingester —
meaning **every politician outside those 11 people had zero scored
evidence and could never clear the 50% coverage gate**, silently, since the
day nationwide rosters shipped. Nothing caught this because roster/ballot
data (offices, `office_terms`, district narrowing) and *evidence* data
(votes, sponsorships, expenditures, endorsements, accountability
mechanisms) are structurally separate pipelines that happen to look
connected on a candidate page — expanding one says nothing about the other.

**Whenever a jurisdiction tier gets added or expanded (a new state, a new
office type, a new region), check every row below for that new territory —
don't assume "the roster exists" means "the evidence pipeline exists too."**

| Evidence type | Table it lands in | What actually feeds it | Real reach as of 2026-09-22 |
|---|---|---|---|
| Roll-call votes → scored positions | `voting_records` → `politician_positions`/`position_codings` | `db/ingest/votes.mjs` (Montgomery Socrata), `db/ingest/congress-votes.mjs` (U.S. House), `db/ingest/senate-votes.mjs` (U.S. Senate), `db/ingest/state-legislature-votes.mjs` (state legislatures, all built 2026-09-22) | Montgomery County Council + the full U.S. Congress + **Maryland and Virginia state legislatures (first pass — 48 more states not yet run, deliberately, see the script's own header for why: MD alone has 26,430 historical bills in OpenStates, so this needs real per-state verification before a blind `--states=all` run, matching the exact same caution `openstates-legislature.mjs`'s own roster ingester already applied)**. Every other DMV-pilot council (PG/Fairfax/Arlington/DC) still has zero votes of any kind. Raw votes only, everywhere — none of these are yet coded onto scoring axes (`politician_positions`); that's a separate, deliberate next step, see §3/D4. |
| Legislative sponsorship (displayed, not scored) | `council_sponsorships` | 5 ingesters, one per jurisdiction (`db/ingest/council-sponsorships*.mjs`) | Montgomery, PG, Fairfax, Arlington, D.C. only. Nothing for Congress, states, or anywhere outside the DMV pilot. |
| Campaign finance / independent expenditures / endorsements | `independent_expenditures`, `endorsements` | Hand-entered via `/admin/transparency` (deliberately admin-curated — every state runs its own system, this genuinely doesn't bulk-automate, see §2) | A handful of Montgomery/DMV races only. No scaling plan exists beyond "an admin does it by hand" — needs a real people-hours plan before it means anything nationwide. |
| Accountability pathways (recall/removal mechanisms) | `accountability_pathways` | Hand-researched, one migration per jurisdiction (charter/statute citations) | The ~40 DMV-pilot jurisdictions (Montgomery + PG + Fairfax + Arlington + D.C. + their municipalities) only. Zero for any state-level seat or anywhere outside the DMV region — a nationwide politician's accountability page is empty. |
| Advisory referenda / mandates / promises | `referenda`, `mandate_commitments`, `promises` | Admin-created per referendum; inherently a *locally-initiated* civic action, not a bulk-ingestible feed | Only Montgomery has ever had one set up. Not quite the same shape of gap as the rows above — "nationwide referenda" isn't a coherent goal the way "nationwide vote data" is — but still only adopted in one place. |
| Expert commentary (§8.2) | `commentator_qualifications`, `commentator_pieces` | Nothing — grep confirms zero code in `app/src` references these tables | Designed (ARCHITECTURE.md) and prototyped, but never actually built into the real app. Not a scaling gap; don't mistake it for one. |

**Process**: before calling any coverage expansion "done," re-run this table
against the new territory. If a row's real reach doesn't include it, that's
either a disclosed, deliberate gap (write it down, same as every other
honest gap in this project) or a new build — never a silent absence a user
has to find by clicking around.
