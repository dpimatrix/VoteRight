-- Audit 2026-11-28, db finding H5 (and web M5, M6; db M2, M4, M5, M7): several
-- guardrails the docs call "load-bearing" were enforced only by app code, or
-- not at all. This migration moves them into the database.
--
-- Constraints that existing rows might not satisfy are added NOT VALID: they
-- bind every new or changed row from now on without failing this migration on
-- old data. Run `ALTER TABLE ... VALIDATE CONSTRAINT ...` later, once the old
-- rows have been checked.

-- ─────────────────────────────────────────────────────────────────────────
-- 1. Append-only history (ARCHITECTURE.md section 9). The event trails and the
--    signed-action chain could be UPDATEd and DELETEd by the app's own role.
--    The escape hatch is deliberate and narrow: a migration that must correct
--    history can run `SET LOCAL voteright.allow_history_edit = 'on'` inside
--    its own transaction, which leaves a reviewable trace in the migration.
-- ─────────────────────────────────────────────────────────────────────────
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

-- The chain itself allowed forks: seq and prev_hash were not unique.
CREATE UNIQUE INDEX idx_signed_actions_seq_unique ON signed_actions (seq);
CREATE UNIQUE INDEX idx_signed_actions_prev_hash ON signed_actions (prev_hash) WHERE prev_hash IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. A position can only score when it carries a citation (SCORING.md S2).
--    politician_positions.citation_id is nullable and usable_for_scoring never
--    looked at it. Also record WHO coded and who confirmed.
-- ─────────────────────────────────────────────────────────────────────────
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

-- ...and a cited position that has usable codings cannot lose its citation.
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

-- ─────────────────────────────────────────────────────────────────────────
-- 3. A promise status change other than the opening 'pending' needs a source.
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE promise_status_events
    ADD CONSTRAINT promise_status_events_cited
    CHECK (status = 'pending' OR citation_id IS NOT NULL) NOT VALID;

-- ─────────────────────────────────────────────────────────────────────────
-- 4. Mandate publish gate. meets_publish_threshold was a boolean the app set;
--    nothing compared turnout with the threshold, and the threshold itself
--    could be 0 (web M6).
-- ─────────────────────────────────────────────────────────────────────────
ALTER TABLE voter_mandates
    ADD CONSTRAINT voter_mandates_threshold_positive
    CHECK (publish_threshold_pct > 0) NOT VALID;
ALTER TABLE voter_mandates
    ADD CONSTRAINT voter_mandates_threshold_met
    CHECK (NOT meets_publish_threshold
           OR (turnout_pct_of_registered IS NOT NULL
               AND turnout_pct_of_registered >= publish_threshold_pct)) NOT VALID;

-- ─────────────────────────────────────────────────────────────────────────
-- 5. archive_url must be a real, timestamped Wayback capture or NULL.
--    Until now several writers filled it with a hand-built URL
--    ("https://web.archive.org/web/0/<url>" or the timestampless form) without
--    ever asking the Wayback Machine to save the page, and the site showed
--    "archived" because the column was not NULL. Those values are cleared
--    here; `node db/archive-pending.mjs` then captures the pages for real.
--    The original URL is untouched, so nothing is lost.
-- ─────────────────────────────────────────────────────────────────────────
UPDATE citations
   SET archive_url = NULL
 WHERE archive_url IS NOT NULL
   AND archive_url !~ '^https://web\.archive\.org/web/[0-9]{14}/';

ALTER TABLE citations
    ADD CONSTRAINT citations_archive_is_snapshot
    CHECK (archive_url IS NULL OR archive_url ~ '^https://web\.archive\.org/web/[0-9]{14}/');

-- ─────────────────────────────────────────────────────────────────────────
-- 6. County FIPS. Migration 112 shipped Beaver County with Armstrong's code
--    ('005'); the file was then edited in place and production was fixed by a
--    hand-run UPDATE, so the ledger could not show the two agree. This records
--    the correction (a no-op where it was already applied), removes the one
--    municipal row that carried its county's FIPS pair, and adds the unique
--    index that would have caught the original mistake.
-- ─────────────────────────────────────────────────────────────────────────
UPDATE jurisdictions SET county_fips = '007'
 WHERE ocd_id = 'ocd-division/country:us/state:pa/county:beaver' AND county_fips <> '007';

UPDATE jurisdictions SET state_fips = NULL, county_fips = NULL
 WHERE ocd_id = 'ocd-division/country:us/state:ca/place:mountain_view';

CREATE UNIQUE INDEX idx_jurisdictions_county_fips
    ON jurisdictions (state_fips, county_fips) WHERE level = 'county';
