import { db } from "./db";
import { sortRaces } from "./raceOrder";
import type { EvidenceCoding, Priority } from "./scoring/engine";

/* ── voting record (D2: ingested facts with citations) ── */
export async function votesFor(politicianId: string, limit = 8) {
  const { rows } = await db().query(
    `SELECT bill_external_id, bill_title, vote, voted_at::text AS date, source_url
       FROM voting_records WHERE politician_id = $1
      ORDER BY voted_at DESC, bill_external_id DESC LIMIT $2`,
    [politicianId, limit],
  );
  return rows as { bill_external_id: string; bill_title: string; vote: string; date: string; source_url: string }[];
}

export async function sponsorshipsFor(politicianId: string, limit = 8) {
  const { rows } = await db().query(
    `SELECT agenda_item_external_id, item_title, role, clip_id, jurisdiction_id,
            meeting_date::text AS date, video_url, staff_report_url
       FROM council_sponsorships WHERE politician_id = $1
      ORDER BY meeting_date DESC, agenda_item_external_id DESC LIMIT $2`,
    [politicianId, limit],
  );
  return rows as {
    agenda_item_external_id: string; item_title: string; role: "lead_sponsor" | "co_sponsor" | "mover" | "seconder";
    clip_id: string; jurisdiction_id: string; date: string; video_url: string; staff_report_url: string | null;
  }[];
}

// Each jurisdiction's council_sponsorships rows link to a different Granicus
// tenant for the meeting-level auto-generated captions -- there is no single
// shared domain. `clip_id` is "unresolved" when the ingester couldn't
// correlate a Granicus clip at all (e.g. a virtual/emergency meeting that
// was never recorded there); no captions link exists in that case.
export const GRANICUS_CAPTIONS_HOST: Record<string, string> = {
  "ocd-division/country:us/state:md/county:montgomery": "montgomerycountymd.granicus.com",
  "ocd-division/country:us/state:md/county:prince_georges": "princegeorgescountymd.granicus.com",
  "ocd-division/country:us/state:va/county:fairfax": "video.fairfaxcounty.gov",
  "ocd-division/country:us/state:va/county:arlington": "arlington.granicus.com",
};

// council_sponsorships is shared across five jurisdictions, each with its
// own ingester/source name -- the candidate page needs this to show the
// correct "current through" date for whichever jurisdiction's citations are
// actually on screen, not a hardcoded single source.
export const SPONSORSHIP_SOURCE_BY_JURISDICTION: Record<string, string> = {
  "ocd-division/country:us/state:md/county:montgomery": "moco-agenda-items",
  "ocd-division/country:us/state:md/county:prince_georges": "pg-agenda-items",
  "ocd-division/country:us/state:va/county:fairfax": "fairfax-agenda-items",
  "ocd-division/country:us/state:va/county:arlington": "arlington-agenda-items",
  "ocd-division/country:us/district:dc": "dc-legislation-items",
};

/* Expected cadence per source, in days (DATA-OPS.md §6). A source finding
   nothing new isn't itself a failure — the county's own data may just not
   have moved — but if it stays quiet for multiple cadence periods in a row,
   that's worth a human glance rather than a silent green pill forever. The
   3x multiplier is a buffer against normal jitter (a source running weekly
   isn't stale after 8 days, only after ~3 weeks of nothing). Unlisted
   sources fall back to a conservative 30-day cadence. */
const INGESTION_CADENCE_DAYS: Record<string, number> = {
  "moco-council-bills": 7, // Legistar votes, weekly per §6
  "moco-agenda-items": 7, // Granicus agenda-item sponsorships, weekly (same council-session cadence)
  "pg-agenda-items": 7, // Prince George's Legistar Web API sponsorships, weekly
  "fairfax-agenda-items": 7, // Fairfax Board Summary PDF movers, weekly
  "arlington-agenda-items": 7, // Arlington County Board minutes PDF movers/seconders, weekly
  "dc-legislation-items": 7, // D.C. LIMS introducers/co-introducers, weekly
  "congress-house-votes": 7, // House roll calls via Congress.gov, weekly (same cadence class as the other legislative-record feeds)
  "senate-votes": 7, // Senate roll calls via senate.gov's own XML feed, weekly
  "state-legislature-votes": 7, // State legislature roll calls via OpenStates (MD+VA first pass), weekly
  "checkpoint-publish": 1, // daily VPS cron (db/checkpoint-and-publish.sh), not a data feed -- see ingestionFreshness doc
  // Added by the 2026-11-28 audit: jobs that used to fail without anyone being told.
  "backup-db": 1, // nightly database backup (db/backup/backup-db.sh) -- a stale or failed row here means NO recent backup
  "archive-pending": 7, // real Wayback captures for citations that have none (db/archive-pending.mjs), weekly
  "migrations-pending": 7, // weekly check that no migration is waiting un-applied (db/migrate.mjs check --log)
  // Actual cadence is every 15 minutes (systemd timer, db/close-and-notify-
  // threads.mjs), not daily -- but data_through there is only ever set to
  // today's date (the column is DATE-typed, day granularity), so 1 day is
  // the finest cadence this ledger can actually express for it. Coarser
  // than ideal, but still catches "this has been failing every single run"
  // within a few days rather than not at all.
  "close-and-notify-threads": 1,
};
const STALE_MULTIPLIER = 3;

export interface IngestionFreshness {
  source: string; status: string; finished: string | null;
  data_through: string | null; rows_upserted: number; note: string | null;
  health: "failed" | "stale" | "fresh"; staleAfterDays: number;
}

/** Latest successful run per source — the honesty stamp (DATA-OPS §6).
    Covers both inbound data feeds (e.g. moco-council-bills) and outbound
    publishing jobs (e.g. checkpoint-publish) that share the same
    ingestion_runs ledger -- see admin/page.tsx for why they're split into
    separate sections despite sharing this one query. health is 'failed'
    (last run errored), 'stale' (running fine, but data_through hasn't
    advanced within a few cadence periods -- the upstream source, or the
    publishing job itself, may have gone quiet), or 'fresh'. */
export async function ingestionFreshness(): Promise<IngestionFreshness[]> {
  const { rows } = await db().query(
    `SELECT DISTINCT ON (source) source, status, finished_at::date::text AS finished,
            data_through::text AS data_through, rows_upserted, note
       FROM ingestion_runs ORDER BY source, started_at DESC`,
  );
  const now = Date.now();
  return rows.map((r) => {
    const cadenceDays = INGESTION_CADENCE_DAYS[r.source] ?? 30;
    const staleAfterDays = cadenceDays * STALE_MULTIPLIER;
    const ageDays = r.data_through ? (now - new Date(r.data_through).getTime()) / 86_400_000 : null;
    const health: "failed" | "stale" | "fresh" =
      r.status === "failed" ? "failed" : ageDays === null || ageDays > staleAfterDays ? "stale" : "fresh";
    return { ...r, health, staleAfterDays } as IngestionFreshness;
  });
}

/* ── data-mode detection ──
   True while the database still carries the fictional dev seed; drives which
   disclosure the scoring surfaces show. After the D1 cutover this returns
   false in production and the real-data disclosure renders instead. */
export async function isSampleData(): Promise<boolean> {
  const { rows } = await db().query(
    `SELECT EXISTS (SELECT 1 FROM politicians WHERE bio LIKE 'Fictional sample%') AS sample`,
  );
  return rows[0]?.sample ?? false;
}

/* ── topics + axes ── */
// residenceJurisdictionId (migration 105): jurisdiction-scopes which axes a
// resident is actually offered. Real gap found live 2026-09-22 -- this had
// no jurisdiction filter at all since the feature was built, so a resident
// anywhere in the country was shown Montgomery-County-specific priority
// questions (MCPS funding, Ride On bus service) regardless of where they
// actually live. Invisible from a Montgomery County resident's own
// perspective, since those axes genuinely do apply there -- exactly why it
// went unnoticed this long.
//
// An axis with jurisdiction_id NULL is nationwide (shown to everyone,
// verified or not -- e.g. future federal axes). A real jurisdiction_id
// reaches a resident only if it's in THEIR OWN jurisdiction ancestor chain
// -- the identical recursive-CTE walk ballotForJurisdiction() already uses
// for offices, so a Montgomery-County-scoped axis correctly reaches a
// Gaithersburg resident (Gaithersburg -> Montgomery County -> Maryland ->
// United States) the same way a Montgomery County office does. Passing
// null (unverified resident, no known residence) makes the recursive CTE
// return zero rows, so only nationwide axes show -- the safe default,
// since nothing county-specific should ever be guessed at.
// requiredLevelForNationwide: null (the default, every viewer-facing
// caller) means NULL/nationwide axes show unconditionally -- correct for
// a RESIDENT, who cares about federal priorities regardless of where they
// live. Passed as a real office level (candidate-profile callers only)
// means NULL axes require THAT level specifically -- correct for a
// CANDIDATE's own profile, where a nationwide axis is only genuinely
// relevant if the office itself is at the level that axis's wording asks
// about (every one of the 8 federal axes reads "should the federal
// government/Congress..."). Real gap found live 2026-09-28: without this,
// a Montgomery councilmember's own profile page showed all 8 federal axes
// too (as harmless-but-noisy "No public position" rows) -- same
// underlying bug axesForCoding() was fixed for the same day, here on the
// display side rather than the coding side.
export async function topicsWithAxes(residenceJurisdictionId: string | null = null, requiredLevelForNationwide: string | null = null) {
  const { rows } = await db().query(
    // published-only (migration 092) -- a resident must never be offered a
    // draft/in_review axis to set a priority against, or code a position
    // to, before it's actually cleared second-person review.
    //
    // `level` added 2026-09-30 for the Priorities view's own level-grouped
    // display (owner request: a flat list mixing "should the county hire
    // more police" next to "should Congress ease cannabis restrictions"
    // with no visual distinction gets genuinely disorienting once more
    // than a handful of axes exist, especially as federal-axis count
    // grows). A NULL axis (nationwide) is federal by construction -- every
    // nationwide axis this project has drafted is worded "the federal
    // government/Congress...", same equivalence the coding-pipeline fixes
    // two days ago already established -- a non-NULL axis's level comes
    // from its own jurisdiction row directly (LEFT JOIN, not the ancestor
    // stack -- that CTE is about ELIGIBILITY, an axis's OWN level is a
    // separate, simpler lookup).
    `WITH RECURSIVE stack AS (
       SELECT j.ocd_id, j.parent_ocd_id FROM jurisdictions j WHERE j.ocd_id = $1
       UNION ALL
       SELECT j.ocd_id, j.parent_ocd_id FROM jurisdictions j JOIN stack s ON j.ocd_id = s.parent_ocd_id
     )
     SELECT t.id AS topic_id, t.name, a.id AS axis_id, a.question, a.negative_pole, a.positive_pole,
            COALESCE(aj.level, 'federal') AS level
       FROM topics t JOIN topic_axes a ON a.topic_id = t.id
       LEFT JOIN jurisdictions aj ON aj.ocd_id = a.jurisdiction_id
      WHERE a.status = 'published'
        AND (
          (a.jurisdiction_id IS NULL AND ($2::text IS NULL OR $2 = 'federal'))
          OR a.jurisdiction_id IN (SELECT ocd_id FROM stack)
        )
      ORDER BY t.name`,
    [residenceJurisdictionId, requiredLevelForNationwide],
  );
  return rows as {
    topic_id: string;
    name: string;
    axis_id: string;
    question: string;
    negative_pole: string;
    positive_pole: string;
    level: string;
  }[];
}

// migration 105 support: a candidate profile's topic-breakdown section needs
// axes relevant to THIS POLITICIAN's own office, not the viewing resident's
// residence -- the same profile should show identically to every viewer,
// including a visitor browsing a jurisdiction they don't live in (already a
// supported, honest pattern elsewhere in this app). Falls back to null
// (nationwide-only) for a politician with no current office_terms row --
// same safe default as an unverified resident.
// Returns both the jurisdiction_id AND the office's own level -- migration
// 106 support needed both: jurisdiction_id feeds topicsWithAxes()'s normal
// ancestor walk (Montgomery-scoped axes reach a Montgomery officeholder),
// but a NULL/nationwide axis needs the office's LEVEL specifically, not
// just a jurisdiction match. Real gap found live 2026-09-28, same day the
// coding-tool equivalent (axesForCoding()) was fixed for the identical
// reason: every one of the 8 federal axes is worded "should the federal
// government/Congress...", so a Montgomery councilmember's own profile
// showing them (as 8 "No public position" rows -- harmless in that no
// wrong CLAIM is made, since that's honestly true, but real display noise
// for a topic that officeholder could never plausibly have a position on)
// is the same underlying bug as the coding-tool one, just on the display
// side rather than the write side.
export async function politicianJurisdiction(politicianId: string): Promise<{ jurisdictionId: string; level: string } | null> {
  const { rows } = await db().query(
    `SELECT o.jurisdiction_id, o.level FROM office_terms ot JOIN offices o ON o.id = ot.office_id
      WHERE ot.politician_id = $1 AND ot.term_end IS NULL LIMIT 1`,
    [politicianId],
  );
  return rows[0] ? { jurisdictionId: rows[0].jurisdiction_id, level: rows[0].level } : null;
}

/* ── anonymous voter (cookie-scoped; verification_tier stays 'unverified') ── */
/* Nationwide expansion: no default residence — a new anonymous user's jurisdiction
   is unknown until they verify a real address (verifyAddress in debates.ts). Assuming
   a county here (as the pilot-only version did) would be actively wrong for anyone
   outside whatever county happened to be hardcoded. */
/* The session -> user lookup that lived here (ensureUser) moved to
   anon.ts's resolveSession() with the 2026-11-28 audit: session ids are no
   longer stored in the clear on the users row (migration 120). */

export interface PriorityInput {
  axisId: string;
  direction: 1 | -1;
  weight: number;
  statement: string;
}

export async function savePriorities(userId: string, items: PriorityInput[]) {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM voter_priorities WHERE user_id = $1`, [userId]);
    for (const it of items) {
      await client.query(
        `INSERT INTO voter_priorities (user_id, topic_id, statement, importance_weight, stance)
         SELECT $1, a.topic_id, $2, $3, jsonb_build_object('axis_id', a.id, 'direction', $4::int)
           FROM topic_axes a WHERE a.id = $5 AND a.status = 'published'`,
        [userId, it.statement, it.weight, it.direction, it.axisId],
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function loadPriorities(userId: string): Promise<(Priority & { statement: string })[]> {
  const { rows } = await db().query(
    `SELECT stance->>'axis_id' AS axis_id, (stance->>'direction')::int AS direction,
            importance_weight, statement
       FROM voter_priorities WHERE user_id = $1`,
    [userId],
  );
  return rows.map((r) => ({
    axisId: r.axis_id as string,
    direction: (r.direction as number) === -1 ? -1 : 1,
    weight: r.importance_weight as Priority["weight"],
    statement: r.statement as string,
  }));
}

/* ── races + candidates ── */
export interface RaceRow {
  id: string;
  title: string;
  seats_elected: number;
  seat_type: string;
}

export async function races(): Promise<RaceRow[]> {
  const { rows } = await db().query(
    `SELECT r.id, o.title, r.seats_elected, o.seat_type, o.level
       FROM races r JOIN offices o ON o.id = r.office_id
       JOIN election_cycles ec ON ec.id = r.election_cycle_id
      -- Current cycle or later only (audit M13): decided races from a
      -- finished cycle used to stay listed indefinitely.
      WHERE EXTRACT(YEAR FROM ec.election_date) >= $1`,
    [(await import("./jurisdictions")).currentCycleYear()],
  );
  // Ordered by prominence, not alphabetically -- callers default to [0]. See
  // raceOrder.ts. `level` is only needed for sorting; dropped so the shape
  // callers (and the native app's JSON) see is unchanged.
  return sortRaces(rows as (RaceRow & { level: string })[]).map((r) => ({
    id: r.id,
    title: r.title,
    seats_elected: r.seats_elected,
    seat_type: r.seat_type,
  }));
}

export interface CandidateRow {
  politician_id: string;
  candidacy_id: string;
  full_name: string;
  party: string | null;
  incumbent: boolean;
  photo_url: string | null;
}

export async function candidatesInRace(raceId: string): Promise<CandidateRow[]> {
  const { rows } = await db().query(
    `SELECT p.id AS politician_id, c.id AS candidacy_id, p.full_name, c.party, p.photo_url,
            EXISTS (SELECT 1 FROM race_incumbents ri WHERE ri.race_id = c.race_id AND ri.politician_id = p.id) AS incumbent
       FROM candidacies c JOIN politicians p ON p.id = c.politician_id
      WHERE c.race_id = $1
      ORDER BY p.full_name`,
    [raceId],
  );
  return rows as CandidateRow[];
}

/**
 * Usable evidence per axis for a set of politicians — the SCORING.md S2 gate lives
 * in the WHERE clause: only usable_for_scoring codings ever reach the engine.
 */
export async function evidenceForPoliticians(politicianIds: string[]) {
  const { rows } = await db().query(
    `SELECT pp.politician_id, pc.axis_id, pc.value, pp.source_type,
            COALESCE(ci.published_at::text, pp.recorded_at::date::text) AS date,
            pp.statement, ci.publisher, ci.title, ci.archive_url
       FROM position_codings pc
       JOIN politician_positions pp ON pp.id = pc.position_id
       JOIN citations ci ON ci.id = pp.citation_id
      -- SCORING.md S2 "always citation-backed": the INNER JOIN means a coding
      -- whose position has no citation never reaches the engine, whoever wrote
      -- the row (audit M5; the database trigger in migration 117 is the
      -- second lock on the same door).
      WHERE pc.usable_for_scoring AND pp.politician_id = ANY($1)`,
    [politicianIds],
  );
  const byPol: Record<string, Record<string, (EvidenceCoding & {
    statement: string; publisher: string | null; title: string | null; archived: boolean;
  })[]>> = {};
  for (const r of rows) {
    const pol = (byPol[r.politician_id] ??= {});
    (pol[r.axis_id] ??= []).push({
      value: r.value,
      sourceType: r.source_type,
      date: r.date,
      statement: r.statement,
      publisher: r.publisher,
      title: r.title,
      archived: r.archive_url !== null,
    });
  }
  return byPol;
}

/* ── candidate profile extras (Phase 1 transparency, §8.1) ── */
export async function politicianProfile(politicianId: string) {
  const pol = await db().query(
    `SELECT p.id, p.full_name, p.party, p.bio, p.photo_url,
            (SELECT o.title FROM office_terms ot JOIN offices o ON o.id = ot.office_id
              WHERE ot.politician_id = p.id AND ot.term_end IS NULL LIMIT 1) AS current_office
       FROM politicians p WHERE p.id = $1`,
    [politicianId],
  );
  if (pol.rowCount === 0) return null;
  const expenditures = await db().query(
    `SELECT iec.name AS committee, ie.direction, ie.amount_usd, ie.expenditure_date::text, ie.purpose,
            ci.publisher, ci.url
       FROM independent_expenditures ie
       JOIN independent_expenditure_committees iec ON iec.id = ie.committee_id
       JOIN citations ci ON ci.id = ie.citation_id
      WHERE ie.benefits_politician_id = $1
      ORDER BY ie.expenditure_date DESC`,
    [politicianId],
  );
  const endorsements = await db().query(
    `SELECT eo.name AS organization, eo.org_type, e.endorsed_at::text, ci.publisher
       FROM endorsements e
       JOIN endorsing_organizations eo ON eo.id = e.organization_id
       JOIN candidacies c ON c.id = e.candidacy_id
       JOIN citations ci ON ci.id = e.citation_id
      WHERE c.politician_id = $1 AND NOT e.rescinded
      ORDER BY e.endorsed_at`,
    [politicianId],
  );
  return {
    ...pol.rows[0],
    expenditures: expenditures.rows,
    endorsements: endorsements.rows,
  };
}

/* ── Phase 2: promises & integrity flags (voter-facing) ── */
export async function promisesFor(politicianId: string) {
  const { rows } = await db().query(
    `SELECT p.id, p.statement, p.current_status, t.name AS topic,
            COALESCE(json_agg(json_build_object(
              'status', e.status, 'note', e.note, 'date', e.recorded_at::date::text,
              'publisher', c.publisher, 'archived', c.archive_url IS NOT NULL
            ) ORDER BY e.recorded_at) FILTER (WHERE e.id IS NOT NULL), '[]') AS events
       FROM promises p
       JOIN topics t ON t.id = p.topic_id
       LEFT JOIN promise_status_events e ON e.promise_id = p.id
       LEFT JOIN citations c ON c.id = e.citation_id
      WHERE p.politician_id = $1
      GROUP BY p.id, t.name
      ORDER BY p.made_at, p.statement`,
    [politicianId],
  );
  return rows as {
    id: string;
    statement: string;
    current_status: string;
    topic: string;
    events: { status: string; note: string | null; date: string; publisher: string | null; archived: boolean }[];
  }[];
}

/** Only published flags ever reach a voter (the CHECK guarantees none are open). */
export async function publishedFlagsFor(politicianId: string) {
  const { rows } = await db().query(
    `SELECT f.id, f.description, f.status,
            COALESCE((SELECT json_agg(json_build_object('publisher', c.publisher, 'title', c.title, 'date', c.published_at::text))
               FROM integrity_flag_citations fc JOIN citations c ON c.id = fc.citation_id
              WHERE fc.integrity_flag_id = f.id), '[]') AS citations,
            COALESCE((SELECT json_agg(json_build_object('status', e.status, 'note', e.note, 'date', e.recorded_at::date::text) ORDER BY e.recorded_at)
               FROM integrity_flag_status_events e WHERE e.integrity_flag_id = f.id), '[]') AS events
       FROM integrity_flags f
      WHERE f.politician_id = $1 AND f.published AND f.status = 'upheld'
        -- Defense in depth behind the DB gate (migration 115): never show a
        -- finding that has no evidence row.
        AND EXISTS (SELECT 1 FROM integrity_flag_citations x WHERE x.integrity_flag_id = f.id)`,
    [politicianId],
  );
  return rows as {
    id: string;
    description: string;
    status: string;
    citations: { publisher: string; title: string; date: string }[];
    events: { status: string; note: string | null; date: string }[];
  }[];
}

/* ── Phase 2: admin console ── */
export async function adminFlags() {
  const { rows } = await db().query(
    `SELECT f.id, f.description, f.status, f.published, p.full_name
       FROM integrity_flags f JOIN politicians p ON p.id = f.politician_id
      ORDER BY (f.status = 'open') DESC, f.created_at DESC`,
  );
  return rows as { id: string; description: string; status: string; published: boolean; full_name: string }[];
}

export async function adminFlagDetail(id: string) {
  const flag = await db().query(
    `SELECT f.id, f.description, f.status, f.published, p.full_name
       FROM integrity_flags f JOIN politicians p ON p.id = f.politician_id WHERE f.id = $1`,
    [id],
  );
  if (flag.rowCount === 0) return null;
  const events = await db().query(
    `SELECT e.status, e.note, e.event_type, e.actor, e.recorded_at::date::text AS date,
            e.recorded_at AS recorded_at, c.publisher, c.title, c.url
       FROM integrity_flag_status_events e LEFT JOIN citations c ON c.id = e.citation_id
      WHERE e.integrity_flag_id = $1 ORDER BY e.recorded_at`,
    [id],
  );
  const cites = await db().query(`SELECT count(*)::int AS n FROM integrity_flag_citations WHERE integrity_flag_id = $1`, [id]);
  return { ...flag.rows[0], events: events.rows, citation_count: cites.rows[0].n as number };
}

/** Attach evidence: create a citation, link it, record an append-only event.
    The URL must be a real https link. publishedAt is the source's own date
    as the operator read it (never defaulted to today -- audit M2). */
export async function adminAttachEvidence(
  flagId: string,
  url: string,
  title: string,
  publisher: string,
  actor: string,
  publishedAt?: string | null,
): Promise<{ ok: true } | { ok: false; reason: "bad_url" | "missing" }> {
  const { httpsUrl } = await import("./validate");
  const { insertCitation } = await import("./citations");
  const clean = httpsUrl(url);
  if (!clean) return { ok: false, reason: "bad_url" };
  if (!title.trim() || !publisher.trim()) return { ok: false, reason: "missing" };
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const citId = await insertCitation(client, {
      url: clean,
      title: title.trim().slice(0, 300),
      publisher: publisher.trim().slice(0, 150),
      publishedAt: publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(publishedAt) ? publishedAt : null,
    });
    await client.query(
      `INSERT INTO integrity_flag_citations (integrity_flag_id, citation_id) VALUES ($1, $2)`,
      [flagId, citId],
    );
    await client.query(
      `INSERT INTO integrity_flag_status_events (integrity_flag_id, status, citation_id, note, event_type, actor)
       SELECT $1, status, $2, 'Evidence attached: ' || $3, 'evidence', $4 FROM integrity_flags WHERE id = $1`,
      [flagId, citId, title.trim().slice(0, 300), actor],
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  return { ok: true };
}

type FlagEventType = "note" | "reply_requested" | "reply_received";

/** Record a workflow step as a TYPED event with the acting admin (audit H1:
    the reply gate used to be a LIKE match on note text). A reply can only be
    recorded after a reply request exists, and a reply request only once. */
export async function adminFlagEvent(
  flagId: string,
  eventType: FlagEventType,
  note: string,
  actor: string,
): Promise<{ ok: true } | { ok: false; reason: "no_reply_request" | "already_requested" | "not_open" | "empty" }> {
  if (!note.trim()) return { ok: false, reason: "empty" };
  const st = await db().query(
    `SELECT f.status,
            EXISTS (SELECT 1 FROM integrity_flag_status_events e
                     WHERE e.integrity_flag_id = f.id AND e.event_type = 'reply_requested') AS requested
       FROM integrity_flags f WHERE f.id = $1`,
    [flagId],
  );
  if (st.rowCount === 0 || st.rows[0].status !== "open") return { ok: false, reason: "not_open" };
  if (eventType === "reply_received" && !st.rows[0].requested) return { ok: false, reason: "no_reply_request" };
  if (eventType === "reply_requested" && st.rows[0].requested) return { ok: false, reason: "already_requested" };
  await db().query(
    `INSERT INTO integrity_flag_status_events (integrity_flag_id, status, note, event_type, actor)
     SELECT $1, status, $2, $3, $4 FROM integrity_flags WHERE id = $1`,
    [flagId, note.trim().slice(0, 4000), eventType, actor],
  );
  return { ok: true };
}

const REPLY_WINDOW_DAYS = 14;

/** Resolve: status + published move together, satisfying CHECK (NOT
    published OR status <> 'open').

    Found live 2026-08-29: nothing here (or anywhere) ever enforced the
    "right of reply before resolution" the disputes page's own copy
    promises. 'upheld' PUBLISHES a negative finding about a real, named
    candidate -- the admin UI hid the Uphold/Dismiss buttons based on
    whether the reply request had merely been SENT, not whether the
    campaign actually got the 14 days that request itself promises them,
    or ever replied. That's a client-side convenience, not a guarantee --
    a direct POST to this action bypassed it entirely. Dismissing isn't
    gated the same way: it doesn't publish anything damaging about anyone,
    so there's no real integrity risk in dismissing an obviously frivolous
    flag quickly. */
/* Audit 2026-11-28 (H1) added three more gates for 'upheld', all checked here
   on the server and backed by the database (migration 115):
     1. at least one linked evidence citation -- "published with evidence"
        used to be written into the trail whether or not any existed;
     2. the reply gate reads typed events (reply_requested / reply_received),
        not note prefixes anyone could type;
     3. two-person rule: when another active admin holds the disputes screen,
        the admin who sent the right-of-reply request cannot also be the one
        who upholds. With a single disputes admin the rule cannot apply, and
        the trail records that the same person did both. */
export async function adminResolveFlag(
  flagId: string,
  outcome: "upheld" | "dismissed",
  note: string,
  actor: { id: string; username: string },
): Promise<{ ok: true } | { ok: false; reason: "reply_window_open" | "no_evidence" | "second_admin_required" | "not_open" }> {
  const cur = await db().query(`SELECT status FROM integrity_flags WHERE id = $1`, [flagId]);
  if (cur.rowCount === 0 || cur.rows[0].status !== "open") return { ok: false, reason: "not_open" };
  let soloNote = "";
  if (outcome === "upheld") {
    const ev = await db().query(`SELECT 1 FROM integrity_flag_citations WHERE integrity_flag_id = $1 LIMIT 1`, [flagId]);
    if (ev.rowCount === 0) return { ok: false, reason: "no_evidence" };
    const { rows } = await db().query(
      `SELECT
         bool_or(event_type = 'reply_received') AS has_reply,
         min(recorded_at) FILTER (WHERE event_type = 'reply_requested') AS reply_sent_at,
         (array_agg(actor ORDER BY recorded_at) FILTER (WHERE event_type = 'reply_requested'))[1] AS requested_by
       FROM integrity_flag_status_events WHERE integrity_flag_id = $1`,
      [flagId],
    );
    const r = rows[0];
    if (!r?.reply_sent_at) return { ok: false, reason: "reply_window_open" };
    const windowElapsed = Date.now() - new Date(r.reply_sent_at).getTime() >= REPLY_WINDOW_DAYS * 86_400_000;
    if (!r.has_reply && !windowElapsed) return { ok: false, reason: "reply_window_open" };
    const others = await db().query(
      `SELECT 1 FROM admin_accounts a JOIN admin_screen_access s ON s.admin_id = a.id
        WHERE s.screen_key = 'disputes' AND a.disabled_at IS NULL AND a.username <> $1 LIMIT 1`,
      [actor.username],
    );
    if ((others.rowCount ?? 0) > 0) {
      if (r.requested_by && r.requested_by === actor.username) return { ok: false, reason: "second_admin_required" };
    } else {
      soloNote = " (Single disputes admin: no second reviewer was available.)";
    }
  }
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE integrity_flags SET status = $2, published = $3, resolved_at = now() WHERE id = $1 AND status = 'open'`,
      [flagId, outcome, outcome === "upheld"],
    );
    await client.query(
      `INSERT INTO integrity_flag_status_events (integrity_flag_id, status, note, event_type, actor)
       VALUES ($1, $2, $3, 'resolved', $4)`,
      [flagId, outcome, note + soloNote, actor.username],
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  return { ok: true };
}

export async function adminCodingQueue() {
  const { rows } = await db().query(
    `SELECT pc.id, pc.value, pc.coder_note, po.full_name, pp.statement, pp.source_type,
            a.key AS axis_key, a.question, a.negative_pole, a.positive_pole,
            c.publisher, c.title, c.published_at::text AS date
       FROM position_codings pc
       JOIN politician_positions pp ON pp.id = pc.position_id
       JOIN politicians po ON po.id = pp.politician_id
       JOIN topic_axes a ON a.id = pc.axis_id
       LEFT JOIN citations c ON c.id = pp.citation_id
      WHERE NOT pc.usable_for_scoring
      ORDER BY pc.coded_at`,
  );
  return rows as {
    id: string; value: number; coder_note: string | null; full_name: string; statement: string;
    source_type: string; axis_key: string; question: string; negative_pole: string;
    positive_pole: string; publisher: string | null; title: string | null; date: string | null;
  }[];
}

export async function adminCodingAction(id: string, action: "confirm" | "reject" | "up" | "down", adminUsername: string) {
  if (action === "confirm") {
    // Records who confirmed (audit M5/L6). The database refuses the confirm if
    // the position has no citation.
    await db().query(
      `UPDATE position_codings pc SET confirmed_by_human = TRUE, confirmed_by = $2, confirmed_at = now()
        WHERE pc.id = $1
          AND EXISTS (SELECT 1 FROM politician_positions pp WHERE pp.id = pc.position_id AND pp.citation_id IS NOT NULL)`,
      [id, adminUsername],
    );
  } else if (action === "reject") {
    await db().query(`DELETE FROM position_codings WHERE id = $1 AND NOT usable_for_scoring`, [id]);
  } else {
    await db().query(
      `UPDATE position_codings SET value = GREATEST(-2, LEAST(2, value + $2)) WHERE id = $1 AND NOT usable_for_scoring`,
      [id, action === "up" ? 1 : -1],
    );
  }
}
