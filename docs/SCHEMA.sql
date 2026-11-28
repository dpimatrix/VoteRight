-- VoteRight relational schema (PostgreSQL)
-- See ARCHITECTURE.md Section 5 for design rationale.
-- Requires: PostgreSQL 15+ (UNIQUE NULLS NOT DISTINCT); CREATE EXTENSION IF NOT EXISTS pgcrypto; -- for gen_random_uuid()
-- Extensions are created here (they used to be mentioned only in comments, so a
-- fresh database failed at the first gin_trgm_ops index -- audit 2026-11-28, db H3).
--   pgcrypto: gen_random_uuid() on PostgreSQL < 13 (built in from 13 on; harmless there)
--   pg_trgm:  accountability_campaigns' duplicate-detection similarity search (migration 089)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ══════════════════════════════════════════════════════════════
-- GEOGRAPHY & OFFICES
-- ══════════════════════════════════════════════════════════════

CREATE TABLE jurisdictions (
    ocd_id          TEXT PRIMARY KEY,               -- e.g. 'ocd-division/country:us/state:md/county:montgomery'
    name            TEXT NOT NULL,
    level           TEXT NOT NULL CHECK (level IN ('country','state','county','municipal','school_district','special_district')),
    parent_ocd_id   TEXT REFERENCES jurisdictions(ocd_id),
    state_fips      TEXT,                           -- US Census state FIPS (e.g. '24' = MD); nationwide address resolution keys off this pair instead of a hardcoded county check
    county_fips     TEXT,                           -- US Census county FIPS (e.g. '031' = Montgomery Co., MD); D.C. is its own county-equivalent ('11'/'001')
    registered_voter_count INTEGER,                 -- refreshed periodically from official SBE stats; denominator for voter_mandates turnout_pct_of_registered
    registered_voter_count_as_of DATE
);

CREATE TABLE politicians (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name       TEXT NOT NULL,
    bioguide_id     TEXT UNIQUE,                     -- Congress members only; UNIQUE added migration 060 after a real duplicate-ingestion bug
    openstates_id   TEXT UNIQUE,                     -- state legislators only; identity anchor for db/ingest/openstates-legislature.mjs, added migration 062
    external_ids    JSONB NOT NULL DEFAULT '{}',     -- { "ballotready_id": "...", "ocd_person_id": "..." }
    current_office_id UUID,                         -- FK added after offices table exists; several politicians may share one office row (multi-seat at-large offices)
    party           TEXT,
    photo_url       TEXT,                            -- re-hosted local path (app/public/politicians/), never a third-party URL -- see PolAvatar.tsx + politicians/ATTRIBUTION.md; auto-populated for Congress members (db/ingest/congress.mjs, 2026-08-14), hand-curated for County Council
    bio             TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE offices (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    title           TEXT NOT NULL,                  -- 'County Executive', 'Council District 1'
    seat_type       TEXT NOT NULL CHECK (seat_type IN ('single','at_large','district')),
    seat_count      SMALLINT NOT NULL DEFAULT 1,    -- >1 for multi-seat pools: Montgomery County Council elects 4 at-large members from one countywide contest
    term_length_years SMALLINT NOT NULL,
    is_partisan     BOOLEAN NOT NULL DEFAULT TRUE,
    is_elected      BOOLEAN NOT NULL DEFAULT TRUE,      -- some office types flip elected/appointed across jurisdictions (e.g. clerks); only elected seats get races
    level           TEXT NOT NULL CHECK (level IN ('federal','state','county','municipal','school_board','judicial'))
);

ALTER TABLE politicians
    ADD CONSTRAINT fk_politicians_current_office
    FOREIGN KEY (current_office_id) REFERENCES offices(id);

CREATE TABLE election_cycles (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,                  -- '2026 Maryland Primary'
    election_date   DATE NOT NULL,
    election_type   TEXT NOT NULL CHECK (election_type IN ('primary','general','special','municipal')),
    commentary_promotion_blackout_days INTEGER NOT NULL DEFAULT 0,   -- see Section 8.2: commentary stays viewable, never pushed/featured, inside this window
    CHECK (commentary_promotion_blackout_days >= 0)
);

CREATE TABLE races (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    election_cycle_id   UUID NOT NULL REFERENCES election_cycles(id),
    office_id           UUID NOT NULL REFERENCES offices(id),
    seats_elected       SMALLINT NOT NULL DEFAULT 1,    -- how many candidacies can end 'won': 4 for the at-large Council contest
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),  -- migration 097 -- lets the coverage-alert watchdog find newly-tracked seats
    UNIQUE (election_cycle_id, office_id)
);

-- incumbency is a join table, not a singular column on races — a multi-seat at-large
-- contest (the pilot county's own Council) has several sitting incumbents at once
CREATE TABLE race_incumbents (
    race_id         UUID NOT NULL REFERENCES races(id),
    politician_id   UUID NOT NULL REFERENCES politicians(id),
    PRIMARY KEY (race_id, politician_id)
);

CREATE TABLE candidacies (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    politician_id   UUID NOT NULL REFERENCES politicians(id),
    race_id         UUID NOT NULL REFERENCES races(id),
    party           TEXT,
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','withdrawn','won','lost')),
    website         TEXT,
    social_links    JSONB NOT NULL DEFAULT '{}',
    UNIQUE (politician_id, race_id)
);

-- ══════════════════════════════════════════════════════════════
-- ISSUES & VOTER INTENT
-- ══════════════════════════════════════════════════════════════

CREATE TABLE topics (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    parent_id       UUID REFERENCES topics(id),
    description     TEXT,
    UNIQUE NULLS NOT DISTINCT (parent_id, name)     -- no duplicate topics at the same level, including top level (PostgreSQL 15+)
);

CREATE TABLE users (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_id                 TEXT NOT NULL UNIQUE,     -- external auth provider subject
    display_name            TEXT,
    email_hash              TEXT,                     -- hashed, not raw, if collected at all — pseudonymous, NOT anonymous: emails are dictionary-attackable (Section 10)
    residence_jurisdiction_id TEXT REFERENCES jurisdictions(ocd_id),  -- self-attested + address-format verified
    congressional_district  TEXT,                      -- Census geocoder BASENAME (e.g. "8"); NULL until re-verified, added migration 075
    state_senate_district   TEXT,                      -- Census geocoder BASENAME; NULL until re-verified, added migration 075
    state_house_district    TEXT,                       -- Census geocoder BASENAME (e.g. "34A" for MD split sub-districts); NULL until re-verified, added migration 075
    county_council_district TEXT,                      -- Montgomery County ArcGIS lookup (third-party arcgis.com mirror -- montgomeryplans.org, the county's own planning-dept server, is unreachable from the production VPS); NULL unless resident is in Montgomery County, added migration 078
    board_of_education_district TEXT,                  -- Montgomery County ArcGIS lookup, added 2026-08-14: gis4.montgomerycountymd.gov (the county's OWN service, a different domain than the unreachable one above -- confirmed reachable); NULL unless resident is in Montgomery County
    appellate_circuit TEXT,                             -- Maryland's 7 appellate judicial circuits (Md. Constitution Art. IV, §14), added migration 082 -- pure offline county-FIPS lookup, no GIS query needed; NULL unless resident is in Maryland
    verification_tier      TEXT NOT NULL DEFAULT 'unverified'
                              -- 'payment_verified' (migration 085, 2026-08-19) replaces the never-built
                              -- govt_id_verified tier -- a successful card/ACH charge or a reconciled
                              -- check IS the identity signal, not a government ID document check. See
                              -- payment_settings/payment_verifications below and ARCHITECTURE.md §9.2.
                              CHECK (verification_tier IN ('unverified','email_verified','address_verified','payment_verified')),
    -- Membership subscription (migration 087, 2026-08-19, ARCHITECTURE.md
    -- §14) -- ORTHOGONAL to verification_tier above: a subscription funds
    -- the platform and never affects voting weight, ballot completeness,
    -- match accuracy, or debate participation. subscription_tier records
    -- the LAST known tier; subscription_status says whether it's actually
    -- in force (see subscriptions.ts's currentTier()).
    subscription_tier      TEXT CHECK (subscription_tier IN ('supporter','patron','champion')),
    stripe_customer_id     TEXT,
    subscription_status    TEXT CHECK (subscription_status IN ('active','trialing','past_due','canceled','incomplete')),
    subscription_current_period_end TIMESTAMPTZ,
    locale                  TEXT NOT NULL DEFAULT 'en',
    deleted_at              TIMESTAMPTZ,              -- MODPA deletion request: row is pseudonymized (auth_id tombstoned, display_name/email_hash cleared), not physically removed — see ARCHITECTURE.md Section 10
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- (Moved below `users`: this table references users(id), and a foreign key
-- cannot point at a table that does not exist yet -- audit 2026-11-28, db H3.)
-- Race/candidate coverage tracking, prioritization signal (migration 091) --
-- which Pending seats (an elected office with no races row this cycle)
-- real address-verified residents actually view. One row per (office,
-- user, day); ON CONFLICT DO NOTHING on repeat same-day visits.
CREATE TABLE pending_seat_views (
    office_id  UUID NOT NULL REFERENCES offices(id),
    user_id    UUID NOT NULL REFERENCES users(id),
    viewed_on  DATE NOT NULL DEFAULT CURRENT_DATE,
    PRIMARY KEY (office_id, user_id, viewed_on)
);

CREATE TABLE voter_priorities (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    topic_id        UUID NOT NULL REFERENCES topics(id),
    statement       TEXT NOT NULL,                    -- the voter's own words: their wish/objective
    importance_weight SMALLINT NOT NULL CHECK (importance_weight BETWEEN 1 AND 5),
    stance          JSONB,                             -- optional structured position, e.g. { "direction": "support", "policy": "rent_stabilization" }
    visibility      TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','anonymous_aggregate','public')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ══════════════════════════════════════════════════════════════
-- EVIDENCE LEDGER (shared by positions, promises, integrity flags)
-- ══════════════════════════════════════════════════════════════

-- One url may legitimately back several rows (different excerpts of the same page for
-- different claims), so there is deliberately no UNIQUE(url); dedup is an ingestion concern.
-- archive_url is nullable at ingest, but the publish workflows for integrity flags and
-- promise status changes require an archived copy before anything goes public (Section 2.3).
CREATE TABLE citations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    url             TEXT NOT NULL,
    archive_url     TEXT,                             -- Wayback Machine snapshot, captured at ingestion time
    title           TEXT,
    publisher       TEXT,
    published_at    DATE,
    retrieved_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    excerpt         TEXT
);

-- OFFICEHOLDING — who holds a seat, from when to when. race_incumbents covers "sitting
-- incumbents in a specific contest"; this is the standing record behind it, and what the
-- "your ballot / your representatives" view reads. politicians.current_office_id is a
-- denormalized convenience over the row here with term_end IS NULL.
CREATE TABLE office_terms (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    office_id       UUID NOT NULL REFERENCES offices(id),
    politician_id   UUID NOT NULL REFERENCES politicians(id),
    term_start      DATE NOT NULL,
    term_end        DATE,                                 -- NULL = currently serving
    how_obtained    TEXT NOT NULL DEFAULT 'elected' CHECK (how_obtained IN ('elected','appointed','succeeded')),
    source_citation_id UUID REFERENCES citations(id),     -- swearing-in record / official roster
    term_start_precise BOOLEAN NOT NULL DEFAULT false,    -- added migration 081: TRUE only when term_start is verified as the CURRENT term's actual start (safe for next-election-year math); default false is the safe direction -- most hand-verified migrations' term_start marks continuous tenure, not the current term, which reads confidently wrong for any reelected incumbent
    UNIQUE (office_id, politician_id, term_start)
);

CREATE TABLE politician_positions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    politician_id   UUID NOT NULL REFERENCES politicians(id),
    topic_id        UUID NOT NULL REFERENCES topics(id),
    statement       TEXT NOT NULL,
    source_type     TEXT NOT NULL CHECK (source_type IN ('campaign_site','questionnaire','debate_transcript','voting_record_inferred','interview')),
    citation_id     UUID REFERENCES citations(id),
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- SCORING SUBSTRATE — see docs/SCORING.md. Alignment is computed over structured,
-- human-confirmed stance codings on per-topic axes, never over raw embedding similarity:
-- an opaque matcher can't satisfy Section 2.3's promise that a score is reproducible and
-- appealable. A model may SUGGEST a coding; a human confirms it before it scores anyone.
CREATE TABLE topic_axes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id        UUID NOT NULL REFERENCES topics(id),
    key             TEXT NOT NULL,                       -- 'rent_stabilization'
    question        TEXT NOT NULL,                       -- the axis phrased as a neutral question
    negative_pole   TEXT NOT NULL,                       -- what -2 means, in words
    positive_pole   TEXT NOT NULL,                       -- what +2 means, in words
    -- Migration 105: NULL = nationwide (shown to every resident); a real
    -- ocd_id scopes this axis to residents whose own jurisdiction ancestor
    -- chain includes it (e.g. Montgomery-County-scoped reaches every
    -- Montgomery resident, including Gaithersburg, via the same walk
    -- ballotForJurisdiction() already does for offices).
    jurisdiction_id TEXT REFERENCES jurisdictions(ocd_id),
    -- Admin-editable-with-guardrails state machine (migration 092):
    -- draft -> in_review -> published -> retired. Existing/seeded rows are
    -- 'published' with no admin attribution (never drafted through the
    -- workflow). See the lock-published trigger below -- wording can never
    -- change once published, only a new axis + retiring the old one.
    status              TEXT NOT NULL DEFAULT 'published'
        CHECK (status IN ('draft', 'in_review', 'published', 'retired')),
    created_by_admin    TEXT,                             -- username, not a hard FK (dev-mode sentinel admin has no admin_accounts row)
    reviewed_by_admin   TEXT,
    published_at        TIMESTAMPTZ,
    retired_at           TIMESTAMPTZ,
    superseded_by_axis_id UUID REFERENCES topic_axes(id),
    UNIQUE (topic_id, key),
    CONSTRAINT topic_axes_reviewer_not_author
        CHECK (reviewed_by_admin IS NULL OR reviewed_by_admin <> created_by_admin)
);

-- Once published, an axis's wording is locked -- a rewording must be a new,
-- separately-versioned axis, never a silent mutation of one candidates have
-- already been coded against.
CREATE FUNCTION topic_axes_lock_published() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'published' AND (
       NEW.question      IS DISTINCT FROM OLD.question OR
       NEW.negative_pole IS DISTINCT FROM OLD.negative_pole OR
       NEW.positive_pole IS DISTINCT FROM OLD.positive_pole OR
       NEW.topic_id       IS DISTINCT FROM OLD.topic_id OR
       NEW.key            IS DISTINCT FROM OLD.key
     ) THEN
    RAISE EXCEPTION 'topic_axes: cannot edit the wording of a published axis (id %) -- draft a new axis and retire this one instead', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER topic_axes_lock_published_trigger
    BEFORE UPDATE ON topic_axes
    FOR EACH ROW EXECUTE FUNCTION topic_axes_lock_published();

CREATE TABLE position_codings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    position_id     UUID NOT NULL REFERENCES politician_positions(id),
    axis_id         UUID NOT NULL REFERENCES topic_axes(id),
    value           SMALLINT NOT NULL CHECK (value BETWEEN -2 AND 2),
    coding_method   TEXT NOT NULL DEFAULT 'staff' CHECK (coding_method IN ('staff','model_suggested')),
    confirmed_by_human BOOLEAN NOT NULL DEFAULT FALSE,
    -- scoring reads ONLY rows where this is TRUE — a generated column, not a convention
    usable_for_scoring BOOLEAN GENERATED ALWAYS AS (coding_method = 'staff' OR confirmed_by_human) STORED,
    coder_note      TEXT,
    coded_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (position_id, axis_id)
);

CREATE TABLE promises (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    politician_id   UUID NOT NULL REFERENCES politicians(id),
    topic_id        UUID NOT NULL REFERENCES topics(id),
    statement       TEXT NOT NULL,
    made_at         DATE,
    origin_citation_id UUID REFERENCES citations(id),
    current_status  TEXT NOT NULL DEFAULT 'pending'
                      CHECK (current_status IN ('pending','in_progress','kept','broken','compromised','stalled')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- append-only history so a status is always explainable, never just overwritten
CREATE TABLE promise_status_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    promise_id      UUID NOT NULL REFERENCES promises(id),
    status          TEXT NOT NULL CHECK (status IN ('pending','in_progress','kept','broken','compromised','stalled')),
    citation_id     UUID REFERENCES citations(id),
    note            TEXT,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE voting_records (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    politician_id   UUID NOT NULL REFERENCES politicians(id),
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    bill_external_id TEXT NOT NULL,                   -- id in source system (OpenStates/LegiScan/Legistar/Congress.gov)
    bill_title      TEXT NOT NULL,
    vote            TEXT NOT NULL CHECK (vote IN ('yea','nay','abstain','absent')),
    voted_at        DATE NOT NULL,
    source_url      TEXT NOT NULL,
    ingested_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (politician_id, bill_external_id)
);

-- Council-sponsorship evidence: who introduced/co-sponsored a real agenda
-- item, with a link to the exact video moment and the staff report --
-- verified live against Montgomery County's Granicus AgendaViewer
-- (montgomerycountymd.granicus.com, view_id=169) 2026-08-01. Displayed as
-- its own citation card, same as voting_records -- NOT fed into
-- politician_positions/scoring in this pass (no topic-coding workflow
-- exists yet to responsibly assign a sponsored bill to a policy axis).
CREATE TABLE council_sponsorships (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    politician_id           UUID NOT NULL REFERENCES politicians(id),
    jurisdiction_id         TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    role                    TEXT NOT NULL CHECK (role IN ('lead_sponsor','co_sponsor','mover','seconder')), -- mover/seconder: VA boards' parliamentary convention, distinct from MD's bill sponsorship
    clip_id                 TEXT NOT NULL,     -- Granicus clip id for the full meeting
    agenda_item_external_id TEXT NOT NULL,     -- Granicus meta_id -- unique per agenda item
    meeting_date            DATE NOT NULL,
    item_title              TEXT NOT NULL,
    video_url               TEXT NOT NULL,     -- MediaPlayer.php jump link for this item
    staff_report_url        TEXT,              -- not every item has one
    ingested_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (politician_id, agenda_item_external_id)
);

-- ══════════════════════════════════════════════════════════════
-- TRANSPARENCY: OUTSIDE MONEY, BALLOT-AUTHENTICITY CHECKS & ENDORSEMENTS
-- Generalizes three feature gaps identified from local reporting patterns
-- (independent-expenditure disclosure, "is this the real ballot?" mailer
-- confusion, endorsement tracking) into sourced platform capabilities fed
-- by official filings — never by any single commentator's specific claims.
-- ══════════════════════════════════════════════════════════════

CREATE TABLE independent_expenditure_committees (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    committee_type  TEXT NOT NULL CHECK (committee_type IN
                      ('super_pac','slate_mailer_committee','ballot_issue_committee','party_committee','other')),
    registration_id TEXT,                        -- filer ID with the state/county board of elections
    external_ids    JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE independent_expenditures (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    committee_id    UUID NOT NULL REFERENCES independent_expenditure_committees(id),
    race_id         UUID REFERENCES races(id),
    benefits_politician_id UUID REFERENCES politicians(id),   -- nullable: may target a ballot measure instead
    direction       TEXT NOT NULL CHECK (direction IN ('supporting','opposing')),
    amount_usd      NUMERIC(12,2) NOT NULL,
    expenditure_date DATE NOT NULL,
    purpose         TEXT,                         -- e.g. 'digital ads', 'mailers'
    citation_id     UUID NOT NULL REFERENCES citations(id),   -- the campaign-finance filing itself; never bare assertion
    ingested_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- lets a user check a suspicious mailer/robocall/flyer against a sourced finding of
-- whether it's an actual official ballot, rather than relying on any one report of
-- any one mailer — generalizes the "styled like an official sample ballot" problem
CREATE TABLE campaign_communications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submitted_by_user_id UUID REFERENCES users(id),     -- null if staff/system-ingested
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    communication_type TEXT NOT NULL CHECK (communication_type IN
                      ('mailer','flyer','robocall','text_message','digital_ad','other')),
    title           TEXT NOT NULL,                -- e.g. '"Democratic Team" sample ballot mailer'
    image_or_media_url TEXT,                       -- photo/scan of the item, our object storage
    claimed_authority TEXT,                        -- what the item itself claims to be, e.g. 'Official Sample Ballot'
    actual_sponsor  TEXT,                          -- who actually paid for it, per campaign-finance disclosure
    is_official_ballot BOOLEAN,                           -- verified fact, not the submitter's opinion — NULL until verification resolves it
    verification_status TEXT NOT NULL DEFAULT 'unverified'
                      CHECK (verification_status IN ('unverified','verified_unofficial','verified_official','disputed')),
    citation_id     UUID REFERENCES citations(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- both gates are constraints, not comments: no verified finding without a source,
    -- and no is_official_ballot verdict while the row is still unverified
    CHECK (verification_status = 'unverified' OR citation_id IS NOT NULL),
    CHECK (verification_status <> 'unverified' OR is_official_ballot IS NULL)
);

CREATE TABLE endorsing_organizations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,                 -- e.g. 'Greater Capital Area Association of Realtors'
    org_type        TEXT NOT NULL CHECK (org_type IN
                      ('union','trade_association','advocacy_group','editorial_board','party_organization','elected_official','other')),
    external_ids    JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE endorsements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES endorsing_organizations(id),
    candidacy_id    UUID NOT NULL REFERENCES candidacies(id),
    endorsed_at     DATE,
    citation_id     UUID NOT NULL REFERENCES citations(id),   -- an endorsement claim always needs a source
    rescinded       BOOLEAN NOT NULL DEFAULT FALSE,
    rescinded_at    DATE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- EXPERT COMMENTARY — see Section 8.2. Inclusion is by objective, disclosed rule, never
-- a staff pick: a commentator qualifies automatically by meeting a tunable coverage
-- threshold, not because someone decided they count as an expert. Kept structurally
-- separate from `citations` — a commentary piece is someone's analysis, not evidentiary
-- backing for a platform-asserted fact, and must never be used as a promise/integrity_flag
-- citation_id as if it carried the same evidentiary weight as a primary source.
-- That wall is table-level, not URL-level: ingestion flags any new citations row whose
-- domain matches a qualified commentator's outlet for human review before it may back
-- a published flag or status change.
CREATE TABLE commentator_inclusion_rules (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    min_pieces_count INTEGER NOT NULL DEFAULT 12,       -- tunable: sustained beat coverage, not a one-off op-ed
    lookback_months INTEGER NOT NULL DEFAULT 12,        -- tunable window the count is measured over
    requires_disclosed_affiliations BOOLEAN NOT NULL DEFAULT TRUE,
    requires_real_byline BOOLEAN NOT NULL DEFAULT TRUE, -- no anonymous accounts
    effective_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE commentators (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    outlet          TEXT,
    bio             TEXT,
    disclosed_affiliations TEXT,                        -- mandatory self-disclosure (paid newsletter, unpaid blog, campaign ties, etc.)
    byline_verified BOOLEAN NOT NULL DEFAULT FALSE,      -- confirmed real, accountable identity — not anonymous
    outreach_status TEXT NOT NULL DEFAULT 'not_contacted'
                      CHECK (outreach_status IN ('not_contacted','invited','responded','declined','no_response')),
    -- 'declined' has defined behavior: the commentator is delisted from rail placement
    -- (recorded as a 'delisted_by_request' status event); users citing their public
    -- articles in debate arguments is unaffected
    outreach_initiated_at TIMESTAMPTZ,
    current_status  TEXT NOT NULL DEFAULT 'eligible'
                      CHECK (current_status IN ('eligible','under_review','disqualified','reinstated','delisted_by_request')),  -- see commentator_status_events for the append-only trail behind it
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A status change about a NAMED commentator — above all a disqualification ('undisclosed
-- campaign payment found') — is a claim about a real person, and gets the same discipline
-- Section 2.3 imposes everywhere else: sourced, disputable, append-only, with right of
-- reply. The platform must not hold candidates to a higher evidentiary standard than it
-- holds itself to when cutting a commentator.
CREATE TABLE commentator_status_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    commentator_id  UUID NOT NULL REFERENCES commentators(id),
    status          TEXT NOT NULL CHECK (status IN ('eligible','under_review','disqualified','reinstated','delisted_by_request')),
    reason          TEXT,
    citation_id     UUID REFERENCES citations(id),       -- evidence for the change
    reply_text      TEXT,                                -- the commentator's response (right of reply)
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- a disqualification without evidence is exactly the category of claim Section 2.3 forbids
    CHECK (status <> 'disqualified' OR citation_id IS NOT NULL)
);

-- a computed, re-evaluated fact (same pattern as alignment_scores/opinion_clusters),
-- not a permanent flag — a commentator's qualification can change as they publish more or less
CREATE TABLE commentator_qualifications (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    commentator_id  UUID NOT NULL REFERENCES commentators(id),
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    rule_id         UUID NOT NULL REFERENCES commentator_inclusion_rules(id),
    pieces_counted  INTEGER NOT NULL,                   -- derived from commentator_pieces rows inside the rule window, never a bare hand-entered number
    qualifies       BOOLEAN NOT NULL,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The auditable ledger behind pieces_counted. The counting procedure is where selector
-- power could sneak back in ("what counts as a piece about this jurisdiction?"), so every
-- counted piece is a checkable row with its relevance basis, and the definition of a
-- "piece" lives on the public methodology page. A qualification decision shows its work.
CREATE TABLE commentator_pieces (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    commentator_id  UUID NOT NULL REFERENCES commentators(id),
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    url             TEXT NOT NULL,
    title           TEXT,
    published_at    DATE NOT NULL,
    relevance_basis TEXT,                                -- why this piece counts as coverage of this jurisdiction
    added_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (commentator_id, url)
);

CREATE TABLE commentary_links (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    commentator_id  UUID NOT NULL REFERENCES commentators(id),
    url             TEXT NOT NULL,
    title           TEXT NOT NULL,
    published_at    DATE,
    excerpt         TEXT,
    jurisdiction_id TEXT REFERENCES jurisdictions(ocd_id),
    topic_id        UUID REFERENCES topics(id),
    politician_id   UUID REFERENCES politicians(id),
    race_id         UUID REFERENCES races(id),
    issue_proposal_id UUID,                              -- FK to issue_proposals(id) added below, after that table exists
    added_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ══════════════════════════════════════════════════════════════
-- ALIGNMENT SCORING
-- ══════════════════════════════════════════════════════════════

CREATE TABLE alignment_scores (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    candidacy_id    UUID NOT NULL REFERENCES candidacies(id),
    overall_score   NUMERIC(5,2) NOT NULL,             -- 0.00–100.00
    topic_breakdown JSONB NOT NULL,                     -- [{ topic_id, score, weight_used }]
    algorithm_version TEXT NOT NULL,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, candidacy_id, algorithm_version)
);

-- ══════════════════════════════════════════════════════════════
-- INTEGRITY & ACCOUNTABILITY (see ARCHITECTURE.md Section 2.1-2.3 before touching this)
-- ══════════════════════════════════════════════════════════════

CREATE TABLE integrity_flags (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    politician_id   UUID NOT NULL REFERENCES politicians(id),
    promise_id      UUID REFERENCES promises(id),
    raised_by_user_id UUID REFERENCES users(id),        -- null = system-generated from voting-record contradiction
    description     TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed','disputed')),  -- current status; see integrity_flag_status_events for the append-only trail behind it
    published       BOOLEAN NOT NULL DEFAULT FALSE,      -- only TRUE once dispute workflow clears it
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at     TIMESTAMPTZ,
    -- the publish gate is a constraint, not a comment: only an UPHELD flag can be
    -- public. (Until migration 115 this read status <> 'open', which let a
    -- 'disputed' or 'dismissed' flag be published.) A trigger below also refuses
    -- publication with no evidence row.
    CONSTRAINT integrity_flags_publish_gate CHECK (NOT published OR status = 'upheld')
);

-- append-only history for the single most defamation-exposed object in the schema —
-- status was previously a bare mutable column here, inconsistent with the same
-- "always shows its work" principle already applied to promise_status_events.
CREATE TABLE integrity_flag_status_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    integrity_flag_id UUID NOT NULL REFERENCES integrity_flags(id),
    status          TEXT NOT NULL CHECK (status IN ('open','upheld','dismissed','disputed')),
    citation_id     UUID REFERENCES citations(id),
    note            TEXT,
    -- Migration 115: the workflow step as a typed value (the reply gate used to
    -- be a LIKE match on the note text) and the admin who recorded it.
    event_type      TEXT CHECK (event_type IN
                      ('note','evidence','reply_requested','reply_received','resolved')),
    actor           TEXT,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE integrity_flag_citations (
    integrity_flag_id UUID NOT NULL REFERENCES integrity_flags(id),
    citation_id       UUID NOT NULL REFERENCES citations(id),
    PRIMARY KEY (integrity_flag_id, citation_id)
);

-- Publish gate, part 2 (migration 115): a flag cannot be published unless at
-- least one evidence citation is linked to it.
CREATE FUNCTION integrity_flags_require_evidence() RETURNS trigger AS $$
BEGIN
  IF NEW.published AND NOT EXISTS (
       SELECT 1 FROM integrity_flag_citations c WHERE c.integrity_flag_id = NEW.id) THEN
    RAISE EXCEPTION 'integrity flag % cannot be published without a linked citation', NEW.id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER integrity_flags_require_evidence_trg
    BEFORE INSERT OR UPDATE OF published ON integrity_flags
    FOR EACH ROW EXECUTE FUNCTION integrity_flags_require_evidence();

-- ...and the evidence behind a published flag cannot be unlinked afterwards.
CREATE FUNCTION integrity_flag_citations_keep_published() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM integrity_flags f WHERE f.id = OLD.integrity_flag_id AND f.published)
     AND NOT EXISTS (SELECT 1 FROM integrity_flag_citations c
                      WHERE c.integrity_flag_id = OLD.integrity_flag_id AND c.citation_id <> OLD.citation_id) THEN
    RAISE EXCEPTION 'cannot remove the last citation of a published integrity flag';
  END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER integrity_flag_citations_keep_published_trg
    BEFORE DELETE ON integrity_flag_citations
    FOR EACH ROW EXECUTE FUNCTION integrity_flag_citations_keep_published();

-- jurisdiction-real accountability options. Populated by hand, from actual charter/statute text.
CREATE TABLE accountability_pathways (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    office_id       UUID REFERENCES offices(id),        -- NULL for jurisdiction-wide mechanisms: the charter-amendment petition belongs to the county, not to any one office
    mechanism_type  TEXT NOT NULL CHECK (mechanism_type IN
                      ('next_election_defeat','primary_challenge_support','supermajority_council_removal',
                       'impeachment','criminal_referral','municipal_recall','charter_amendment_petition',
                       'no_removal_mechanism_exists')),
    is_binding      BOOLEAN NOT NULL,
    legal_citation  TEXT NOT NULL,                      -- e.g. 'Montgomery County Charter Section 118', 'Md. Const. Art. XI-A'
    signature_requirement_note TEXT,                    -- petition-type mechanisms only, e.g. '20% of registered voters, or 10,000 signatures, whichever is fewer'
    description     TEXT NOT NULL,
    -- every officeholder mechanism needs its office; only the jurisdiction-wide
    -- charter-amendment petition may float free of one
    CHECK (office_id IS NOT NULL OR mechanism_type = 'charter_amendment_petition')
);

-- A campaign targets either a politician (accountability for a person) or a law/charter
-- change (e.g. organizing support to petition for a recall provision that doesn't yet exist).
-- These are different objects with a different shape, so target_type is a real discriminator,
-- not a label — the CHECK enforces that exactly one target is populated.
CREATE TABLE accountability_campaigns (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pathway_id      UUID NOT NULL REFERENCES accountability_pathways(id),
    target_type     TEXT NOT NULL CHECK (target_type IN ('politician','charter_or_law_change')),
    politician_id   UUID REFERENCES politicians(id),         -- required when target_type = 'politician'
    reform_title    TEXT,                                    -- required when target_type = 'charter_or_law_change', e.g. 'Add recall provision to Montgomery County Charter'
    originating_referendum_id UUID,                          -- FK to referenda(id) added below, after that table exists
    initiated_by_user_id UUID NOT NULL REFERENCES users(id),
    description     TEXT NOT NULL,
    support_count   INTEGER NOT NULL DEFAULT 0,               -- in-app support only — NOT a legal petition signature count
    status          TEXT NOT NULL DEFAULT 'gathering_support'
                      CHECK (status IN ('gathering_support','threshold_met','submitted_to_authority','closed')),
    external_petition_status TEXT DEFAULT 'not_applicable'
                      CHECK (external_petition_status IN
                        ('not_applicable','not_started','gathering_signatures',
                         'submitted_to_board_of_elections','certified','on_ballot','failed_certification')),
    disclosure_text TEXT NOT NULL,                       -- auto-populated, non-editable: what this is / is not
    -- Migration 114: nothing a resident writes about a named person is public
    -- before review. 'pending' = author only; 'removed' = hidden from everyone.
    moderation_status TEXT NOT NULL DEFAULT 'pending'
                      CHECK (moderation_status IN ('pending','approved','removed')),
    moderated_by    TEXT,
    moderated_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
      (target_type = 'politician' AND politician_id IS NOT NULL AND reform_title IS NULL)
      OR
      (target_type = 'charter_or_law_change' AND reform_title IS NOT NULL AND politician_id IS NULL)
    )
);

-- Duplicate-campaign detection (migration 089): trigram similarity search
-- over reform_title, the free-text field reform campaigns get typed into.
-- Politician campaigns are matched by (politician_id, pathway_id) instead
-- (ordinary equality, no index needed beyond the FK columns above).
CREATE INDEX idx_accountability_campaigns_reform_title_trgm
    ON accountability_campaigns USING gin (reform_title gin_trgm_ops);
CREATE INDEX idx_accountability_campaigns_moderation
    ON accountability_campaigns (moderation_status);

-- One support per verified user, attributed — supporting a campaign is a public
-- act in the Section 10.2 sense (like signing a public petition or seconding a
-- proposal), labeled as such at the moment of action. support_count on the
-- campaign is a denormalized tally recomputed from these rows.
CREATE TABLE accountability_campaign_supports (
    campaign_id     UUID NOT NULL REFERENCES accountability_campaigns(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    verification_tier_at_support TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (campaign_id, user_id)
);

-- Optional citation for a campaign's description (migration 090) --
-- mirrors argument_citations exactly, same shared citations ledger.
CREATE TABLE campaign_citations (
    campaign_id     UUID NOT NULL REFERENCES accountability_campaigns(id),
    citation_id     UUID NOT NULL REFERENCES citations(id),
    PRIMARY KEY (campaign_id, citation_id)
);

-- ══════════════════════════════════════════════════════════════
-- DIRECT DEMOCRACY LAYER
-- ══════════════════════════════════════════════════════════════

CREATE TABLE issue_proposals (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_by_user_id UUID NOT NULL REFERENCES users(id),
    jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    topic_id        UUID NOT NULL REFERENCES topics(id),
    title           TEXT NOT NULL,
    body            TEXT NOT NULL,
    second_threshold INTEGER NOT NULL,                   -- scaled to jurisdiction population
    status          TEXT NOT NULL DEFAULT 'seconding'
                      CHECK (status IN ('seconding','debating','referendum','closed','rejected')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE commentary_links
    ADD CONSTRAINT fk_commentary_links_issue_proposal
    FOREIGN KEY (issue_proposal_id) REFERENCES issue_proposals(id);

CREATE TABLE seconds (
    proposal_id     UUID NOT NULL REFERENCES issue_proposals(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    verification_tier_at_second TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (proposal_id, user_id)
);

-- ══════════════════════════════════════════════════════════════
-- ROBERT'S RULES OVERLAY, PART 1: AMENDMENTS
-- See ARCHITECTURE.md Section 7.6 for which RONR concepts do and don't transfer
-- to async, internet-scale debate. A proposed revision to a main proposal,
-- itself requiring its own seconds before adoption — mirrors RONR: an
-- amendment must be seconded and decided before the main motion proceeds.
-- App-layer rule (not expressible as a simple CHECK): an amendment may only
-- be proposed while issue_proposals.status IN ('seconding','debating') —
-- never once a referendum has been scheduled.
-- ══════════════════════════════════════════════════════════════

CREATE TABLE proposal_amendments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_id     UUID NOT NULL REFERENCES issue_proposals(id),
    proposed_by_user_id UUID NOT NULL REFERENCES users(id),
    amended_title   TEXT,
    amended_body    TEXT NOT NULL,
    rationale       TEXT,
    second_threshold INTEGER NOT NULL,
    status          TEXT NOT NULL DEFAULT 'proposed'
                      CHECK (status IN ('proposed','adopted','rejected','withdrawn')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at     TIMESTAMPTZ
);

CREATE TABLE amendment_seconds (
    amendment_id    UUID NOT NULL REFERENCES proposal_amendments(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    verification_tier_at_second TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (amendment_id, user_id)
);

-- original title/body stay untouched (append-only, same pattern as promise_status_events) —
-- this points to whichever amendment is currently adopted, if any, so the debate always
-- shows both the original text and what it was amended to.
ALTER TABLE issue_proposals ADD COLUMN current_amendment_id UUID REFERENCES proposal_amendments(id);

CREATE TABLE forum_threads (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_id     UUID NOT NULL UNIQUE REFERENCES issue_proposals(id),
    opened_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    closes_at       TIMESTAMPTZ NOT NULL,
    status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
    -- Early closure has TWO independent paths (migration 093 built the
    -- first, migration 094 restored the second with real floors -- see
    -- ARCHITECTURE.md §12): an admin's own force-close judgment
    -- (closed_by_admin/closed_reason, triggered by thread_reports below),
    -- and a participant supermajority vote (call_the_question_votes,
    -- gated by the two floors further down) -- the original vote-based
    -- mechanism, minus the flaw that let 1 person exercise it alone.
    -- closed_early/closed_early_at are "did this close before its natural
    -- closes_at date" regardless of which path did it.
    closed_early    BOOLEAN NOT NULL DEFAULT FALSE,
    closed_early_at TIMESTAMPTZ,
    closed_by_admin TEXT,
    closed_reason   TEXT,
    -- ROBERT'S RULES OVERLAY, PART 2: CALLING THE QUESTION, restored with
    -- floors (migration 094) -- see call_the_question_votes below.
    close_early_threshold_pct NUMERIC(4,1) NOT NULL DEFAULT 66.7,   -- RONR default: 2/3
    -- a single one-click agreement vote is too cheap a bar to count as an
    -- "active participant" on its own; this many DISTINCT votes are needed
    -- instead (posting at least one argument always qualifies on its own)
    call_the_question_min_agreement_votes INTEGER NOT NULL DEFAULT 3,
    -- NEW (migration 094): total active participants required before the
    -- vote is even offered -- the actual gap the original design had (a
    -- lone participant's own vote was 100% of a 1-person "supermajority").
    call_the_question_min_active INTEGER NOT NULL DEFAULT 3,
    -- NEW (migration 094): hours since opened_at required before the vote
    -- is even offered -- guarantees latecomers a real minimum window
    -- regardless of how fast a genuine supermajority forms.
    call_the_question_min_open_hours INTEGER NOT NULL DEFAULT 72,
    -- set once by close-and-notify-threads.mjs the first time both floors
    -- above are met, so it can notify participants on that transition
    -- exactly once rather than every run
    ctq_eligible_notified_at TIMESTAMPTZ
);

-- one vote per active participant (posted an argument or cast an agreement
-- vote in this thread) toward closing debate early -- see the two floor
-- columns on forum_threads above for why this doesn't have migration 093's
-- original flaw
CREATE TABLE call_the_question_votes (
    thread_id       UUID NOT NULL REFERENCES forum_threads(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX idx_call_the_question_votes_thread ON call_the_question_votes(thread_id);

-- Member abuse reports on a debate thread (2026-08-24, migration 093) -- the
-- trigger for an admin's force-close decision. Thread-level, not per-
-- argument: addresses a thread devolving into spam/harassment across many
-- posts, not any single flagged argument (already covered by re-running
-- moderate() on an individual argument). One open report per (thread, user)
-- so one person can't inflate the count by repeat-clicking.
CREATE TABLE thread_reports (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id   UUID NOT NULL REFERENCES forum_threads(id),
    user_id     UUID NOT NULL REFERENCES users(id),
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (thread_id, user_id)
);
CREATE INDEX idx_thread_reports_thread ON thread_reports (thread_id, created_at);

-- Notifications (2026-08-24, migration 094) -- in-app + mobile push + email,
-- triggered by debate-thread lifecycle events (closed, newly call-the-
-- question-eligible) but a generic enough shape to cover future event types
-- without another migration. type + joined ids, NOT a pre-rendered message:
-- this app is bilingual throughout (i18n.ts on both platforms), and a
-- message rendered once at creation time in whichever language happened to
-- be active server-side would defeat that -- the client renders the actual
-- text from `type` + the joined thread/proposal title, in the reader's own
-- current language preference, same as every other piece of UI copy here.
CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id),
    type        TEXT NOT NULL CHECK (type IN ('thread_closed', 'ctq_eligible', 'priority_wish_approved', 'priority_wish_rejected', 'jurisdiction_provisioned')),
    proposal_id UUID REFERENCES issue_proposals(id),
    thread_id   UUID REFERENCES forum_threads(id),
    detail      TEXT,                      -- e.g. an admin's closed_reason, when relevant
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications (user_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread ON notifications (user_id) WHERE read_at IS NULL;

-- Mobile push tokens (2026-08-24) -- Expo's push service: free, already
-- part of the Expo toolchain this app is built on, no new vendor decision.
-- One row per (user, device); UNIQUE on token (not (user_id, token)) so
-- re-registering the same physical device under a different current
-- user_id (e.g. after an identity recovery) moves the token rather than
-- leaving two identities both receiving pushes meant for one device.
CREATE TABLE push_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id),
    token       TEXT NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_push_tokens_user ON push_tokens (user_id);

-- Demand-driven jurisdiction provisioning (migration 103, 2026-09-08) --
-- see jurisdictionDemand.ts's own comment for the full reasoning. Only
-- Census FIPS (never a raw address) + the resident's existing pseudonymous
-- user_id; same "one signal per verified user" shape as
-- accountability_campaign_supports.
CREATE TABLE jurisdiction_demand_signals (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    state_fips    TEXT NOT NULL,
    county_fips   TEXT NOT NULL,
    place_name    TEXT,
    user_id       UUID NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (state_fips, county_fips, user_id)
);
CREATE INDEX jurisdiction_demand_signals_locality_idx ON jurisdiction_demand_signals (state_fips, county_fips);

-- Race-free "has admin already been alerted for this county" gate --
-- see migration 103's own comment and jurisdictionDemand.ts's
-- recordJurisdictionDemandSignal for why a plain count threshold isn't
-- enough on its own.
CREATE TABLE jurisdiction_demand_alerts_sent (
    state_fips  TEXT NOT NULL,
    county_fips TEXT NOT NULL,
    alerted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (state_fips, county_fips)
);

-- AI-research draft step for jurisdiction-demand onboarding (migration 110)
-- -- see that migration's own header for the full rationale. Upserted on
-- re-research, not append-only -- a live aid to current onboarding work,
-- not a public record needing history.
CREATE TABLE jurisdiction_demand_research (
    state_fips          TEXT NOT NULL,
    county_fips         TEXT NOT NULL,
    note                TEXT NOT NULL,
    source_urls         JSONB NOT NULL,
    model_version       TEXT NOT NULL,
    requested_by_admin  TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (state_fips, county_fips)
);

-- Opt-in notification email (2026-08-24, owner's vendor choice: Resend) --
-- deliberately separate from verification/identity: users.email_hash above
-- is a hashed, format-checked signal for a tier that was never actually
-- wired to any code path (migration 085's own comment); this is a real,
-- dialable address the user hands over voluntarily, stored raw because a
-- hash can't be sent to. notification_email_verified_at stays NULL until
-- the confirmation link is clicked (notifications.ts's sign/verify
-- NotificationEmailToken) -- prevents both a typo silently going nowhere
-- forever and one person signing a stranger's real address up for
-- notifications about their own activity.
ALTER TABLE users ADD COLUMN notification_email TEXT;
ALTER TABLE users ADD COLUMN notification_email_verified_at TIMESTAMPTZ;

-- format is a real discriminator: exactly one media field must be populated per format,
-- enforced below rather than left to application code, since a debate argument with no
-- content is a moderation and integrity gap, not just a UI bug.
CREATE TABLE arguments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id       UUID NOT NULL REFERENCES forum_threads(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    side            TEXT NOT NULL CHECK (side IN ('for','against','neutral_info')),
    format          TEXT NOT NULL CHECK (format IN ('text','audio','video','youtube')),
    body_text       TEXT,
    audio_url       TEXT,
    video_url       TEXT,                                -- gated serving path (/api/debates/media/{id}), NOT a public URL -- see ARCHITECTURE.md §9.1
    video_duration_seconds INTEGER,
    video_size_bytes BIGINT,                              -- enforced against platform max_video_size_bytes at upload (TBD — see ARCHITECTURE.md Section 9.1)
    youtube_video_id TEXT,                                -- parsed from submitted URL; embedded via YouTube's own player, never downloaded/re-hosted
    youtube_metadata JSONB,                               -- cached title/channel/duration/thumbnail via YouTube Data API, refreshed periodically for link-rot detection
    transcript_text TEXT,                                 -- required for 'audio' and 'video' (our own STT pipeline); NOT auto-generated for 'youtube' — see 9.1
    parent_argument_id UUID REFERENCES arguments(id),     -- rebuttal chain
    moderation_status TEXT NOT NULL DEFAULT 'pending'
                      CHECK (moderation_status IN ('pending','approved','removed')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (
      (format = 'text' AND body_text IS NOT NULL)
      OR (format = 'audio' AND audio_url IS NOT NULL)
      OR (format = 'video' AND video_url IS NOT NULL)
      OR (format = 'youtube' AND youtube_video_id IS NOT NULL)
    )
);

CREATE TABLE argument_citations (
    argument_id     UUID NOT NULL REFERENCES arguments(id),
    citation_id     UUID NOT NULL REFERENCES citations(id),
    PRIMARY KEY (argument_id, citation_id)
);

CREATE TABLE argument_ratings (
    argument_id     UUID NOT NULL REFERENCES arguments(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    rating          TEXT NOT NULL CHECK (rating IN ('helpful','not_helpful','needs_sources')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (argument_id, user_id)
);

-- ══════════════════════════════════════════════════════════════
-- DEBATE SCALING: NEAR-DUPLICATE CLUSTERING & OPINION MAPPING
-- See ARCHITECTURE.md Section 7.5 for how these are computed and displayed.
-- ══════════════════════════════════════════════════════════════

-- Groups near-duplicate arguments on the same side of a thread under one point, so a
-- popular thread reduces to its distinct claims instead of an unreadable flat feed —
-- and so moderation reviews a representative once instead of every restatement of it.
CREATE TABLE argument_clusters (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id       UUID NOT NULL REFERENCES forum_threads(id),
    side            TEXT NOT NULL CHECK (side IN ('for','against','neutral_info')),
    representative_argument_id UUID REFERENCES arguments(id),  -- best-sourced/highest-rated member
    summary         TEXT NOT NULL,                 -- short synthesis of the shared point
    member_count    INTEGER NOT NULL DEFAULT 0,
    algorithm_version TEXT NOT NULL,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE arguments ADD COLUMN cluster_id UUID REFERENCES argument_clusters(id);

-- Per-statement agree/disagree signal, distinct from posting a rebuttal — the raw
-- material opinion_clusters below is computed from (Pol.is-style: cluster users by
-- the similarity of their agree/disagree pattern across many statements, not by text).
CREATE TABLE argument_agreement_votes (
    argument_id     UUID NOT NULL REFERENCES arguments(id),
    user_id         UUID NOT NULL REFERENCES users(id),
    response        TEXT NOT NULL CHECK (response IN ('agree','disagree','pass')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (argument_id, user_id)
);

-- PARTICIPATION PRIVACY (see ARCHITECTURE.md Section 10.2): per-user agreement votes are a
-- political-opinion ledger, held only while the thread needs them (open debate window +
-- opinion-cluster recomputation + audit window), then DELETED. What survives them: the
-- denormalized per-argument tallies below, and the final opinion_clusters snapshots —
-- neither contains a user identity. thread_reports rows get the same private-signal
-- treatment on a privacy deletion request (privacy.ts's executeDeletion()).
ALTER TABLE arguments ADD COLUMN agree_count    INTEGER NOT NULL DEFAULT 0;
ALTER TABLE arguments ADD COLUMN disagree_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE arguments ADD COLUMN pass_count     INTEGER NOT NULL DEFAULT 0;

-- "Camps" of opinion within a thread — recomputed periodically as the agreement-vote
-- matrix grows, not a fixed schema concept. A prior snapshot is superseded, not edited,
-- by inserting a new row with a later computed_at (append pattern, same as promise history).
CREATE TABLE opinion_clusters (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id       UUID NOT NULL REFERENCES forum_threads(id),
    computation_run_id UUID NOT NULL,                -- groups every cluster produced by one batch, so a snapshot is addressable as a set rather than by matching timestamps
    label           TEXT,                            -- human-assigned once a camp stabilizes; else 'Cluster A' etc.
    member_user_count INTEGER NOT NULL,
    representative_argument_ids JSONB NOT NULL,       -- statements that most distinguish this camp
    bridging_argument_ids JSONB,                      -- statements most camps agree on despite an overall split
    algorithm_version TEXT NOT NULL,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prompts for a citation on a specific unsourced factual assertion within an argument,
-- at submission time — deliberately NOT a generic "this is opinion, rephrase to be
-- objective" classifier. A debate needs opinions; the gap this closes is a bare claim
-- of fact ("this will cost $907/year") presented with no source. Always dismissible;
-- never blocks submission. See ARCHITECTURE.md Section 7.7.
CREATE TABLE argument_claim_flags (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    argument_id     UUID NOT NULL REFERENCES arguments(id),
    claim_text      TEXT NOT NULL,                -- the specific span/sentence flagged as a factual assertion
    detection_method TEXT NOT NULL DEFAULT 'model' CHECK (detection_method IN ('model','human_review')),
    algorithm_version TEXT,
    prompted_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    author_response TEXT NOT NULL DEFAULT 'pending'
                      CHECK (author_response IN ('pending','added_citation','marked_as_opinion','dismissed')),
    resulting_citation_id UUID REFERENCES citations(id)   -- populated if author_response = 'added_citation'
);

-- ══════════════════════════════════════════════════════════════
-- AI DEBATE AGENTS: one-shot, evidence-grounded, imbalance-triggered.
-- See ARCHITECTURE.md Section 7.8. Generates a single steel-manned
-- argument for whichever side is thin, from citations already in (or
-- newly researched into) the evidence ledger — never a running AI-vs-AI
-- debate loop, and always disclosed as machine-authored. Held to a
-- HARD sourcing requirement (fully_sourced) that humans are never held
-- to in Section 7.7 — a claim-detection nudge is right for protected
-- human opinion, but an AI tool explicitly pitched as evidence-grounded
-- analysis can and should be required to back every factual sentence.
-- ══════════════════════════════════════════════════════════════

CREATE TABLE ai_debate_runs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id       UUID NOT NULL REFERENCES forum_threads(id),
    side_generated  TEXT NOT NULL CHECK (side_generated IN ('for','against')),
    trigger_reason  TEXT NOT NULL CHECK (trigger_reason IN ('side_imbalance','staff_requested')),
    triggered_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    model_version   TEXT NOT NULL,
    prompt_version  TEXT NOT NULL,
    grounding_citation_ids JSONB NOT NULL DEFAULT '[]',   -- every citation used, pre-existing or freshly researched by the agent
    fully_sourced   BOOLEAN NOT NULL,                     -- machine-checked: every factual sentence maps to a citation
    status          TEXT NOT NULL DEFAULT 'completed'
                      CHECK (status IN ('completed','failed_sourcing_check','withdrawn')),
    disclosure_text TEXT NOT NULL DEFAULT
      'Generated by an AI system from sourced material, not submitted by a person. Not a substitute for a human voice in this debate.',
    resulting_argument_id UUID REFERENCES arguments(id)
);

-- an argument is now authored by a human OR by an AI debate run — never both,
-- and an AI-authored argument always traces back to the run that produced it
ALTER TABLE arguments ADD COLUMN author_type TEXT NOT NULL DEFAULT 'human' CHECK (author_type IN ('human','ai_agent'));
ALTER TABLE arguments ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE arguments ADD COLUMN ai_debate_run_id UUID REFERENCES ai_debate_runs(id);
ALTER TABLE arguments ADD CONSTRAINT chk_arguments_author_type CHECK (
  (author_type = 'human' AND user_id IS NOT NULL AND ai_debate_run_id IS NULL)
  OR
  (author_type = 'ai_agent' AND ai_debate_run_id IS NOT NULL AND user_id IS NULL)
);

CREATE TABLE referenda (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_id     UUID NOT NULL UNIQUE REFERENCES issue_proposals(id),
    question_text   TEXT NOT NULL,
    options         JSONB NOT NULL DEFAULT '["yes","no"]',
    opens_at        TIMESTAMPTZ NOT NULL,
    closes_at       TIMESTAMPTZ NOT NULL,
    eligibility_jurisdiction_id TEXT NOT NULL REFERENCES jurisdictions(ocd_id),
    status          TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','open','closed','published')),
    disclosure_text TEXT NOT NULL DEFAULT
      'This is an unofficial, advisory poll. It has no legal effect and is not an official ballot.'
);

ALTER TABLE accountability_campaigns
    ADD CONSTRAINT fk_accountability_campaigns_referendum
    FOREIGN KEY (originating_referendum_id) REFERENCES referenda(id);

-- BALLOT SECRECY: identity (who voted, enforcing one-person-one-vote and eligibility
-- weighting) and choice (what they voted) are deliberately split across two tables,
-- rather than one referendum_votes row holding user_id + choice together forever.
-- The join key between them (ballot_token_id -> referendum_ballot_tokens.id -> user_id)
-- is real and queryable until the post-certification retention window nulls the
-- token's user_id — this is a link deliberately SEVERED by redaction, not one that's
-- absent from day one. See ARCHITECTURE.md Section 10.1 for the retention rule and
-- the honest limits of this as "practical secrecy" rather than a cryptographic
-- e-voting guarantee.
CREATE TABLE referendum_ballot_tokens (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referendum_id   UUID NOT NULL REFERENCES referenda(id),
    user_id         UUID REFERENCES users(id),            -- nulled out after the post-certification retention window
    verification_tier_at_issuance TEXT NOT NULL,
    issued_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    redeemed_at     TIMESTAMPTZ,                           -- set once the token has been used to cast a ballot; a token can only be redeemed once
    UNIQUE (referendum_id, user_id)
);

-- deliberately has NO user_id column — a ballot is identified only by which
-- (single-use) token redeemed it, never by who that token was issued to
CREATE TABLE referendum_ballots (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referendum_id   UUID NOT NULL REFERENCES referenda(id),
    ballot_token_id UUID NOT NULL UNIQUE REFERENCES referendum_ballot_tokens(id),
    choice          TEXT NOT NULL,
    cast_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- choice must be one of the referendum's declared options — a cross-table rule, so it's a
-- trigger rather than a CHECK; a case-variant or garbage write would otherwise silently
-- corrupt the tally every voter_mandate downstream depends on
CREATE FUNCTION enforce_ballot_choice() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM referenda r
        WHERE r.id = NEW.referendum_id
          AND NEW.choice IN (SELECT jsonb_array_elements_text(r.options))
    ) THEN
        RAISE EXCEPTION 'ballot choice "%" is not among the options of referendum %', NEW.choice, NEW.referendum_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_referendum_ballots_valid_choice
    BEFORE INSERT OR UPDATE OF choice, referendum_id ON referendum_ballots
    FOR EACH ROW EXECUTE FUNCTION enforce_ballot_choice();

CREATE TABLE voter_mandates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referendum_id   UUID NOT NULL UNIQUE REFERENCES referenda(id),
    office_id       UUID REFERENCES offices(id),           -- which officeholder's scorecard this overlays, if any
    mandate_summary TEXT NOT NULL,
    turnout_count   INTEGER NOT NULL,
    margin_pct      NUMERIC(5,2) NOT NULL,
    -- PUBLISH LEGITIMACY GATE — a mandate from a handful of self-selected app users
    -- should not carry the same public presentation as one with real turnout. This is
    -- a real gate, not just a disclaimer: overlay_status cannot be 'published' unless
    -- meets_publish_threshold is true, enforced by the CHECK below.
    turnout_pct_of_registered NUMERIC(6,3),                -- turnout_count / jurisdictions.registered_voter_count, computed at publish time
    publish_threshold_pct NUMERIC(5,2) NOT NULL DEFAULT 1.0,  -- minimum turnout %, tunable per jurisdiction size (a real column, not a hardcoded constant, same disclosed/auditable instinct as second_threshold)
    meets_publish_threshold BOOLEAN NOT NULL DEFAULT FALSE,
    overlay_status  TEXT NOT NULL DEFAULT 'below_threshold_unpublished'
                      CHECK (overlay_status IN ('below_threshold_unpublished','published','acknowledged_by_office','addressed','ignored')),
    published_at    TIMESTAMPTZ,
    CHECK (overlay_status = 'below_threshold_unpublished' OR meets_publish_threshold = TRUE)
);

-- MANDATE → CANDIDACY → PROMISE loop (see ARCHITECTURE.md Section 7.9). The point of a
-- published mandate is to be carried out, not just displayed: every candidacy in the next
-- race for the mandate's office is asked to take a public, sourced position on each
-- standing mandate BEFORE the election — so a candidate can no longer coast on name
-- recognition while privately intending to ignore what voters actually asked for. A
-- 'commit' from the eventual winner becomes a promises row, which the existing
-- promise-tracking machinery then holds them to.
CREATE TABLE mandate_commitments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voter_mandate_id UUID NOT NULL REFERENCES voter_mandates(id),
    candidacy_id    UUID NOT NULL REFERENCES candidacies(id),
    stance          TEXT NOT NULL DEFAULT 'no_response'
                      CHECK (stance IN ('commit','decline','no_response')),
    statement       TEXT,                                 -- the candidate's own words, if any
    citation_id     UUID REFERENCES citations(id),        -- the candidate's public statement, on the record
    resulting_promise_id UUID REFERENCES promises(id),    -- populated when a committed candidate wins
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (voter_mandate_id, candidacy_id),
    -- an attributed stance is a factual claim about a named candidate — it needs a source;
    -- 'no_response' is the only stance the platform may assert without one
    CHECK (stance = 'no_response' OR citation_id IS NOT NULL)
);

-- ══════════════════════════════════════════════════════════════
-- PRIVACY RIGHTS (MODPA — Md. Code, Com. Law §14-4601 et seq.)
-- In-app request mechanism: the consumer files from their cookie identity,
-- the admin console works the queue against the statutory clock (45 days,
-- one 45-day extension; appeals decided within 60). Deletion executes the
-- Section 10 pseudonymization, never a physical row purge of public acts.
-- ══════════════════════════════════════════════════════════════

CREATE TABLE privacy_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    request_type    TEXT NOT NULL CHECK (request_type IN ('access','correction','deletion','portability','appeal')),
    details         TEXT,
    response_contact TEXT,                              -- volunteered by the requester for the reply; nothing else uses it
    appeal_of       UUID REFERENCES privacy_requests(id),
    status          TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','completed','denied')),
    received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_at          TIMESTAMPTZ NOT NULL,               -- computed at intake: +45 days (+60 for appeals)
    resolved_at     TIMESTAMPTZ,
    resolution_note TEXT,
    CHECK ((request_type = 'appeal') = (appeal_of IS NOT NULL))
);

-- Ingestion ledger (docs/DATA-OPS.md §6; migration 001): one row per automated
-- run, drives the admin freshness panel and voter-facing "data current
-- through" stamps.
CREATE TABLE ingestion_runs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source          TEXT NOT NULL,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at     TIMESTAMPTZ,
    status          TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','succeeded','failed')),
    rows_upserted   INTEGER NOT NULL DEFAULT 0,
    rows_skipped    INTEGER NOT NULL DEFAULT 0,
    data_through    DATE,
    note            TEXT
);

-- ══════════════════════════════════════════════════════════════
-- TRUST & IDENTITY
-- ══════════════════════════════════════════════════════════════

CREATE TABLE verification_records (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    method          TEXT NOT NULL CHECK (method IN ('address_attestation','third_party_id_check')),
    provider_reference TEXT,                              -- opaque token from vendor, never raw ID/doc
    verified_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at      TIMESTAMPTZ,
    -- The jurisdiction THIS specific attestation resolved to (migration 096)
    -- -- users.residence_jurisdiction_id only ever holds the LATEST one, so
    -- without this a referendum's anti-gaming "verified before it opened"
    -- check had no way to confirm which jurisdiction an old attestation was
    -- actually for. See issueBallot() in app/src/lib/referenda.ts.
    jurisdiction_id TEXT REFERENCES jurisdictions(ocd_id)
);

-- Append-only lifecycle log for a participant's signing keypair(s) — the client
-- generates the keypair and never sends the private key; this only ever sees the
-- public key. 'rotated' = the user proactively retired this key for a new one (no
-- compromise implied); 'revoked' = this key is invalidated, typically because a
-- backup export was suspected compromised. Either way the key stops being valid
-- for NEW signatures as of created_at — signatures made before that instant remain
-- verifiable (signed_actions checks validity as of the signing time, not now).
CREATE TABLE user_key_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    event           TEXT NOT NULL CHECK (event IN ('registered','rotated','revoked','used_from_new_context','recovered')), -- 'recovered' added migration 088, 2026-08-19 -- identity recovery via key backup, see ARCHITECTURE.md §10.3
    public_key      TEXT NOT NULL,                        -- raw Ed25519 public key, base64
    public_key_fingerprint TEXT NOT NULL,                 -- short hash, the lookup key used elsewhere
    context_hash    TEXT,                                 -- hashed IP+User-Agent at event time (anomaly detection)
    acknowledged_at TIMESTAMPTZ,                           -- 'used_from_new_context' only — dismissed via the in-app banner
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per non-repudiable participant action (arguments, proposals, seconds,
-- accountability support — never referendum ballot choices or argument agreement
-- votes; see ARCHITECTURE.md Section 10.1/10.2, deliberately unsigned by design).
-- chain_hash links every row to the one before it in strict append order, so a
-- later edit or deletion breaks the chain — this is what makes tampering
-- detectable, not merely disallowed by convention.
CREATE TABLE signed_actions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seq             BIGSERIAL,                             -- strict append order for the chain, independent of created_at ties
    user_id         UUID NOT NULL REFERENCES users(id),
    public_key_fingerprint TEXT NOT NULL,                  -- must match a not-yet-revoked user_key_events row as of created_at
    action_type     TEXT NOT NULL CHECK (action_type IN ('argument','issue_proposal','second','accountability_support')),
    canonical_payload TEXT NOT NULL,                       -- exact string the signature covers, server-reconstructed — never trust a client-supplied payload/hash
    signature       TEXT NOT NULL,                         -- Ed25519 signature, base64
    prev_hash       TEXT,                                  -- chain_hash of the prior row; NULL only for the very first row ever
    chain_hash      TEXT NOT NULL UNIQUE,                  -- hash(prev_hash || canonical_payload || signature)
    context_hash    TEXT,                                  -- hashed IP+User-Agent (anomaly detection)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE arguments ADD COLUMN signed_action_id UUID REFERENCES signed_actions(id);
ALTER TABLE issue_proposals ADD COLUMN signed_action_id UUID REFERENCES signed_actions(id);
ALTER TABLE seconds ADD COLUMN signed_action_id UUID REFERENCES signed_actions(id);
ALTER TABLE accountability_campaign_supports ADD COLUMN signed_action_id UUID REFERENCES signed_actions(id);

-- Sybil/coordinated-manipulation detection (ARCHITECTURE.md §9, migration
-- 084, added 2026-08-15). Flags for human review, never auto-blocks -- see
-- app/src/lib/anomalyDetection.ts. Every occurrence of a watched action is
-- logged here regardless of outcome (what velocity checking counts
-- against); anomaly_flags only gets a row when a check actually trips.
CREATE TABLE action_context_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    -- Full list as of migration 119. ('thread_report' has been written by the app
    -- since migration 093 but was missing from this file.)
    action_type     TEXT NOT NULL CONSTRAINT action_context_log_action_type_check CHECK (action_type IN
                      ('address_verification','second','call_the_question','thread_report','referendum_ballot',
                       'accountability_support','payment_verification')),
    context_hash    TEXT,                                   -- hashed IP+User-Agent, same convention as signed_actions/user_key_events above
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_action_context_log_lookup ON action_context_log (context_hash, action_type, created_at);

CREATE TABLE anomaly_flags (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id),
    action_type     TEXT NOT NULL CONSTRAINT anomaly_flags_action_type_check CHECK (action_type IN
                      ('address_verification','second','call_the_question','thread_report','referendum_ballot',
                       'accountability_support','payment_verification')),
    -- 'shared_payment_method' (migration 119): a payment held because its card or
    -- bank account had already verified other identities.
    reason          TEXT NOT NULL CONSTRAINT anomaly_flags_reason_check CHECK (reason IN
                      ('ip_velocity','geo_mismatch','shared_payment_method')),
    detail          TEXT,
    context_hash    TEXT,
    related_id      UUID,
    reviewed_at     TIMESTAMPTZ,
    reviewed_action TEXT CHECK (reviewed_action IN ('dismissed', 'confirmed_ok', 'user_flagged_for_review')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_anomaly_flags_unreviewed ON anomaly_flags (created_at) WHERE reviewed_at IS NULL;

-- Payment-as-verification (migration 085, 2026-08-19). Originally
-- multi-gateway (Stripe + Authorize.Net) -- see that migration's header
-- comment and ARCHITECTURE.md §9.2 for that history. Authorize.Net (and
-- the active_gateway selector between it and Stripe) removed entirely via
-- migration 102 (2026-09-05): never configured or tested against a real
-- account, and VoteRight fully committed to Stripe as the sole gateway.
CREATE TABLE payment_settings (
    id                          INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    fee_cents                   INT,
    stripe_secret_key           TEXT,
    stripe_publishable_key      TEXT,
    stripe_webhook_secret       TEXT,
    check_payment_enabled       BOOLEAN NOT NULL DEFAULT true,
    check_instructions          TEXT,
    -- Admin-created Stripe Price references for the fixed donation tiles
    -- (migration 100) -- NULL means that tile falls back to an inline
    -- price at request time rather than a reused, cleanly-reported one;
    -- see createDonationCheckoutSession's own comment.
    donation_price_id_20        TEXT,
    donation_price_id_50        TEXT,
    donation_price_id_100       TEXT,
    donation_price_id_500       TEXT,
    donation_price_id_1000      TEXT,
    -- Dedicated webhook secret for donation Checkout Sessions (migration
    -- 101) -- own destination, separate from the fee webhook secret
    -- above and from subscription_settings' own.
    donation_webhook_secret     TEXT,
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO payment_settings (id) VALUES (1);

-- Donor record-keeping (migration 101) -- see that migration's own
-- comment for why this exists despite the donation checkout flow itself
-- being deliberately built to keep no local record: defensive, in case
-- VoteRight's eventual 501(c)(3) determination applies retroactively.
CREATE TABLE donation_records (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    stripe_checkout_session_id  TEXT NOT NULL UNIQUE,
    donor_name                  TEXT,
    donor_email                 TEXT,
    amount_cents                INT NOT NULL,
    currency                    TEXT NOT NULL DEFAULT 'usd',
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payment_verifications (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id),
    method                  TEXT NOT NULL CHECK (method IN ('card', 'ach', 'check')),
    gateway                 TEXT CHECK (gateway IN ('stripe')), -- narrowed from ('stripe', 'authorizenet') by migration 102
    amount_cents            INT NOT NULL,
    currency                TEXT NOT NULL DEFAULT 'usd',
    gateway_transaction_id  TEXT,
    status                  TEXT NOT NULL DEFAULT 'pending'
                              -- 'processing' (migration 095): an atomically-claimed
                              -- in-flight charge, between the claim and the external
                              -- gateway call returning -- see that migration's own
                              -- comment for the idempotency gap it closes (written
                              -- while Authorize.Net was still a live code path; the
                              -- same claim/idempotency shape still applies to Stripe).
                              CHECK (status IN ('pending', 'processing', 'succeeded', 'failed', 'refunded')),
    check_reference_code    TEXT,
    reconciled_by           TEXT,
    reconciled_at           TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_at             TIMESTAMPTZ
);
-- A gateway transaction can be recorded only once.
CREATE UNIQUE INDEX idx_payment_verifications_gateway_txn ON payment_verifications (gateway, gateway_transaction_id) WHERE gateway_transaction_id IS NOT NULL;
CREATE INDEX idx_payment_verifications_user ON payment_verifications (user_id, created_at DESC);
-- The admin reconciliation queue: pending checks only.
CREATE INDEX idx_payment_verifications_pending_check
    ON payment_verifications (created_at) WHERE method = 'check' AND status = 'pending';

-- Per-admin accounts + per-screen access (migration 086, 2026-08-19).
-- Replaces the single shared ADMIN_TOTP_SECRET model -- see
-- ARCHITECTURE.md §10.3 for the full reasoning and db/bootstrap-admin.mjs
-- for seeding the first account.
CREATE TABLE admin_accounts (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username     TEXT NOT NULL UNIQUE,
    totp_secret  TEXT NOT NULL,
    email        TEXT,        -- optional operational-alert destination (migration 097), not a login credential
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    disabled_at  TIMESTAMPTZ
);

CREATE TABLE admin_screen_access (
    admin_id    UUID NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
    screen_key  TEXT NOT NULL,
    granted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (admin_id, screen_key)
);

-- Membership & sustainability funding (migration 087, 2026-08-19,
-- ARCHITECTURE.md §14). Recurring Stripe Billing, deliberately separate
-- from payment_settings/payment_verifications (migration 085's one-time
-- PaymentIntent flow) -- own webhook destination/secret.
CREATE TABLE subscription_plans (
    tier            TEXT PRIMARY KEY CHECK (tier IN ('supporter', 'patron', 'champion')),
    display_name    TEXT NOT NULL,
    price_display   TEXT,
    stripe_price_id TEXT,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO subscription_plans (tier, display_name, price_display) VALUES
    ('supporter', 'Supporter', '$4/mo'),
    ('patron', 'Civic Patron', '$12/mo'),
    ('champion', 'Civic Champion', '$40/mo');

CREATE TABLE subscription_settings (
    id                    INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    stripe_webhook_secret TEXT,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO subscription_settings (id) VALUES (1);

-- Champion-tier bulk/API access (§14.1). One active key per user in
-- practice (application-enforced); raw key shown once, only its hash
-- persisted.
CREATE TABLE api_keys (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id),
    key_hash     TEXT NOT NULL UNIQUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ
);
CREATE INDEX idx_api_keys_user ON api_keys (user_id) WHERE revoked_at IS NULL;

-- Admin operational alerts + Priority-Wishes (migration 097, 2026-09-03).
-- Single global watermark for the coverage-alert watchdog script --
-- "last time we told admins about newly-Tracked seats" -- not a state
-- machine of its own, same "one settings-shaped row" instinct as other
-- single-row config tables in this schema.
CREATE TABLE coverage_notification_state (
    id                SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    last_notified_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO coverage_notification_state (id) VALUES (1);

-- A resident suggests a new priority axis; staff review and decide.
-- Modeled on issue_proposals' own propose -> review -> becomes-official
-- shape (already live for debate topics), not a new governance pattern.
-- An approved wish does NOT automatically become a topic_axes row --
-- staff still write the final, balanced axis wording (priorityAxes.ts)
-- using the wish as input; this table records only the suggestion and
-- its disposition.
CREATE TABLE priority_wishes (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submitter_id  UUID NOT NULL REFERENCES users(id),
    statement     TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note    TEXT,
    decided_by    UUID REFERENCES admin_accounts(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_at    TIMESTAMPTZ,
    -- Set when an admin actually drafts an axis FROM this wish (migration
    -- 104) -- an audit trail from suggestion to real axis, and what lets
    -- the admin console show "approved, not yet drafted" as a real queue
    -- instead of the wish just vanishing once decided.
    linked_axis_id UUID REFERENCES topic_axes(id)
);

-- ══════════════════════════════════════════════════════════════
-- INDEXES
-- ══════════════════════════════════════════════════════════════

CREATE INDEX idx_offices_jurisdiction ON offices(jurisdiction_id);
CREATE INDEX idx_candidacies_race ON candidacies(race_id);
CREATE INDEX idx_voter_priorities_user ON voter_priorities(user_id);
CREATE INDEX idx_voter_priorities_topic ON voter_priorities(topic_id);
CREATE INDEX idx_politician_positions_politician ON politician_positions(politician_id);
CREATE INDEX idx_promises_politician ON promises(politician_id);
CREATE INDEX idx_promise_status_events_promise ON promise_status_events(promise_id);
CREATE INDEX idx_voting_records_politician ON voting_records(politician_id);
CREATE INDEX idx_council_sponsorships_politician ON council_sponsorships(politician_id);
CREATE INDEX idx_alignment_scores_user ON alignment_scores(user_id);
CREATE INDEX idx_integrity_flags_politician ON integrity_flags(politician_id);
CREATE INDEX idx_integrity_flag_status_events_flag ON integrity_flag_status_events(integrity_flag_id);
CREATE INDEX idx_issue_proposals_jurisdiction ON issue_proposals(jurisdiction_id);
CREATE INDEX idx_arguments_thread ON arguments(thread_id);
CREATE INDEX idx_referendum_ballot_tokens_referendum ON referendum_ballot_tokens(referendum_id);
CREATE INDEX idx_referendum_ballots_referendum ON referendum_ballots(referendum_id);
CREATE INDEX idx_accountability_campaigns_politician ON accountability_campaigns(politician_id) WHERE politician_id IS NOT NULL;
CREATE INDEX idx_accountability_campaigns_pathway ON accountability_campaigns(pathway_id);
CREATE INDEX idx_accountability_campaign_supports_campaign ON accountability_campaign_supports(campaign_id);
CREATE INDEX idx_accountability_pathways_office ON accountability_pathways(office_id) WHERE office_id IS NOT NULL;
CREATE INDEX idx_arguments_cluster ON arguments(cluster_id) WHERE cluster_id IS NOT NULL;
CREATE INDEX idx_argument_clusters_thread ON argument_clusters(thread_id);
CREATE INDEX idx_argument_agreement_votes_argument ON argument_agreement_votes(argument_id);
CREATE INDEX idx_opinion_clusters_thread ON opinion_clusters(thread_id);
CREATE INDEX idx_proposal_amendments_proposal ON proposal_amendments(proposal_id);
CREATE INDEX idx_amendment_seconds_amendment ON amendment_seconds(amendment_id);
CREATE INDEX idx_independent_expenditures_politician ON independent_expenditures(benefits_politician_id) WHERE benefits_politician_id IS NOT NULL;
CREATE INDEX idx_independent_expenditures_race ON independent_expenditures(race_id);
CREATE INDEX idx_campaign_communications_jurisdiction ON campaign_communications(jurisdiction_id);
CREATE INDEX idx_endorsements_candidacy ON endorsements(candidacy_id);
CREATE INDEX idx_endorsements_organization ON endorsements(organization_id);
CREATE INDEX idx_argument_claim_flags_argument ON argument_claim_flags(argument_id);
CREATE INDEX idx_commentary_links_commentator ON commentary_links(commentator_id);
CREATE INDEX idx_commentary_links_politician ON commentary_links(politician_id) WHERE politician_id IS NOT NULL;
CREATE INDEX idx_commentary_links_jurisdiction ON commentary_links(jurisdiction_id);
CREATE INDEX idx_commentator_qualifications_commentator ON commentator_qualifications(commentator_id);
CREATE INDEX idx_commentator_pieces_commentator ON commentator_pieces(commentator_id);
CREATE INDEX idx_commentator_status_events_commentator ON commentator_status_events(commentator_id);
CREATE INDEX idx_topic_axes_topic ON topic_axes(topic_id);
CREATE INDEX idx_position_codings_position ON position_codings(position_id);
CREATE INDEX idx_position_codings_axis ON position_codings(axis_id) WHERE usable_for_scoring;
CREATE INDEX idx_ai_debate_runs_thread ON ai_debate_runs(thread_id);
CREATE INDEX idx_arguments_ai_debate_run ON arguments(ai_debate_run_id) WHERE ai_debate_run_id IS NOT NULL;
CREATE INDEX idx_arguments_parent ON arguments(parent_argument_id) WHERE parent_argument_id IS NOT NULL;
CREATE INDEX idx_promises_topic ON promises(topic_id);
CREATE INDEX idx_race_incumbents_politician ON race_incumbents(politician_id);
CREATE INDEX idx_mandate_commitments_mandate ON mandate_commitments(voter_mandate_id);
CREATE INDEX idx_mandate_commitments_candidacy ON mandate_commitments(candidacy_id);
CREATE INDEX idx_office_terms_office ON office_terms(office_id);
CREATE INDEX idx_office_terms_politician ON office_terms(politician_id);
CREATE INDEX idx_office_terms_current ON office_terms(office_id) WHERE term_end IS NULL;
CREATE INDEX idx_privacy_requests_user ON privacy_requests(user_id);
CREATE INDEX idx_privacy_requests_open ON privacy_requests(due_at) WHERE status IN ('received','in_progress');
CREATE INDEX idx_ingestion_runs_source ON ingestion_runs(source, started_at DESC);
CREATE INDEX idx_user_key_events_user ON user_key_events(user_id, created_at DESC);
CREATE INDEX idx_user_key_events_fingerprint ON user_key_events(public_key_fingerprint);
CREATE INDEX idx_signed_actions_user ON signed_actions(user_id);
CREATE INDEX idx_signed_actions_fingerprint ON signed_actions(public_key_fingerprint);
CREATE INDEX idx_signed_actions_seq ON signed_actions(seq DESC);
CREATE INDEX priority_wishes_pending_idx ON priority_wishes (created_at) WHERE status = 'pending';
CREATE INDEX priority_wishes_approved_undrafted_idx ON priority_wishes (created_at)
  WHERE status = 'approved' AND linked_axis_id IS NULL;

-- ══════════════════════════════════════════════════════════════
-- AUDIT HARDENING (migrations 116-120, 2026-11-28)
-- Kept together, as ALTERs, so this section reads the same as the migrations
-- that produced it. Each block names its migration; the reasoning lives there.
-- ══════════════════════════════════════════════════════════════

-- ── 116: debate moderation, acting moderator, per-household cap ──
ALTER TABLE issue_proposals
    ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (moderation_status IN ('pending','approved','removed')),
    ADD COLUMN moderated_by TEXT,
    ADD COLUMN moderated_at TIMESTAMPTZ;
CREATE INDEX idx_issue_proposals_moderation ON issue_proposals (moderation_status);

ALTER TABLE arguments
    ADD COLUMN moderated_by TEXT,
    ADD COLUMN moderated_at TIMESTAMPTZ;

ALTER TABLE verification_records
    ADD COLUMN address_hash TEXT;            -- HMAC of the geocoder's matched address; never the address
CREATE INDEX idx_verification_records_address_hash
    ON verification_records (address_hash, verified_at) WHERE address_hash IS NOT NULL;

-- ── 117: guardrails enforced by the database ──
-- Append-only history. A migration that must correct history can run
-- SET LOCAL voteright.allow_history_edit = 'on' inside its own transaction.
CREATE FUNCTION forbid_history_edit() RETURNS trigger AS $$
BEGIN
  IF current_setting('voteright.allow_history_edit', true) = 'on' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER promise_status_events_append_only
    BEFORE UPDATE OR DELETE ON promise_status_events
    FOR EACH ROW EXECUTE FUNCTION forbid_history_edit();
CREATE TRIGGER integrity_flag_status_events_append_only
    BEFORE UPDATE OR DELETE ON integrity_flag_status_events
    FOR EACH ROW EXECUTE FUNCTION forbid_history_edit();
CREATE TRIGGER commentator_status_events_append_only
    BEFORE UPDATE OR DELETE ON commentator_status_events
    FOR EACH ROW EXECUTE FUNCTION forbid_history_edit();
CREATE TRIGGER signed_actions_append_only
    BEFORE UPDATE OR DELETE ON signed_actions
    FOR EACH ROW EXECUTE FUNCTION forbid_history_edit();

-- The chain cannot fork.
CREATE UNIQUE INDEX idx_signed_actions_seq_unique ON signed_actions (seq);
CREATE UNIQUE INDEX idx_signed_actions_prev_hash ON signed_actions (prev_hash) WHERE prev_hash IS NOT NULL;

-- A coding can only be usable for scoring when its position carries a citation.
ALTER TABLE position_codings
    ADD COLUMN coded_by TEXT,
    ADD COLUMN confirmed_by TEXT,
    ADD COLUMN confirmed_at TIMESTAMPTZ;

CREATE FUNCTION position_codings_require_citation() RETURNS trigger AS $$
BEGIN
  IF (NEW.coding_method = 'staff' OR NEW.confirmed_by_human)
     AND NOT EXISTS (SELECT 1 FROM politician_positions p
                      WHERE p.id = NEW.position_id AND p.citation_id IS NOT NULL) THEN
    RAISE EXCEPTION 'coding % cannot be usable for scoring: its position has no citation', NEW.id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER position_codings_require_citation_trg
    BEFORE INSERT OR UPDATE OF coding_method, confirmed_by_human, position_id ON position_codings
    FOR EACH ROW EXECUTE FUNCTION position_codings_require_citation();

CREATE FUNCTION politician_positions_keep_citation() RETURNS trigger AS $$
BEGIN
  IF NEW.citation_id IS NULL AND OLD.citation_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM position_codings c WHERE c.position_id = NEW.id AND c.usable_for_scoring) THEN
    RAISE EXCEPTION 'position % has scoring codings and cannot lose its citation', NEW.id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER politician_positions_keep_citation_trg
    BEFORE UPDATE OF citation_id ON politician_positions
    FOR EACH ROW EXECUTE FUNCTION politician_positions_keep_citation();

-- A promise status change other than the opening 'pending' needs a source.
ALTER TABLE promise_status_events
    ADD CONSTRAINT promise_status_events_cited
    CHECK (status = 'pending' OR citation_id IS NOT NULL);

-- The mandate publish gate compares real numbers, and the threshold is never 0.
ALTER TABLE voter_mandates
    ADD CONSTRAINT voter_mandates_threshold_positive CHECK (publish_threshold_pct > 0);
ALTER TABLE voter_mandates
    ADD CONSTRAINT voter_mandates_threshold_met
    CHECK (NOT meets_publish_threshold
           OR (turnout_pct_of_registered IS NOT NULL
               AND turnout_pct_of_registered >= publish_threshold_pct));

-- archive_url is a real, timestamped Wayback capture or NULL.
ALTER TABLE citations
    ADD CONSTRAINT citations_archive_is_snapshot
    CHECK (archive_url IS NULL OR archive_url ~ '^https://web\.archive\.org/web/[0-9]{14}/');

-- One county row per FIPS pair (migration 112 shipped a wrong code unnoticed).
CREATE UNIQUE INDEX idx_jurisdictions_county_fips
    ON jurisdictions (state_fips, county_fips) WHERE level = 'county';

-- ── 118: admin sign-in ──
ALTER TABLE admin_accounts
    ADD COLUMN password_hash TEXT,                    -- scrypt; NULL = must set one at next sign-in
    ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN locked_until TIMESTAMPTZ,
    ADD COLUMN last_totp_step BIGINT,                 -- a code is single-use
    ADD COLUMN sessions_valid_after TIMESTAMPTZ;      -- sign-out invalidates earlier sessions

-- ── 119: payment abuse controls ──
ALTER TABLE payment_verifications
    ADD COLUMN method_fingerprint_hash TEXT,   -- HMAC of Stripe's card/bank fingerprint
    ADD COLUMN hold_reason TEXT,               -- set when a succeeded payment did NOT promote the user
    ADD COLUMN released_by TEXT,
    ADD COLUMN released_at TIMESTAMPTZ;
CREATE INDEX idx_payment_verifications_fingerprint
    ON payment_verifications (method_fingerprint_hash) WHERE method_fingerprint_hash IS NOT NULL;

-- ── 120: visitor sessions ──
-- The session id (cookie on the web, header in the app) is stored only as a
-- SHA-256; users.auth_id no longer holds it. Revocable; idle sessions expire.
CREATE TABLE user_sessions (
    session_hash  TEXT PRIMARY KEY,            -- 'h:' || hex(sha256(session id)); never the id itself
    user_id       UUID NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at    TIMESTAMPTZ
);
CREATE INDEX idx_user_sessions_user ON user_sessions (user_id);

-- ── 121: what a vote was on ──
-- A roll call tied to a bill is not always a vote on the bill: it can be a
-- motion to table or recommit, cloture, an amendment or a rule. NULL = the
-- source gives no question (or the row predates this column).
ALTER TABLE voting_records
    ADD COLUMN vote_question TEXT,
    ADD COLUMN chamber TEXT;
