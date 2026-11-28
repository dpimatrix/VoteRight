-- Audit 2026-11-28. Four related debate-flow gaps, one migration.
--
-- 1. Web M4: a proposal's title and body went public the moment it was filed,
--    with no review and no way for an admin to take one down. Proposals now
--    carry the same moderation state arguments already have. Existing rows are
--    grandfathered as approved (they are already in the public flow, most with
--    seconds or an open thread); review them once in /admin/moderation.
--
-- 2. Web L6: moderation decisions recorded no acting admin.
--
-- 3. Web H5: the UI and the privacy notice both say agreement votes are
--    "private and deleted after the debate closes". Nothing ever deleted them.
--    The app now deletes a thread's per-user agreement and call-the-question
--    rows when it closes (the per-argument totals on `arguments` stay). This
--    migration clears the rows of every thread that has ALREADY closed, so the
--    promise is also true for the past.
--
-- 4. Web H3: nothing limited how many identities one street address could
--    verify. verification_records gets a keyed hash of the geocoder's matched
--    address (never the address itself) so the app can cap identities per
--    household.

ALTER TABLE issue_proposals
    ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (moderation_status IN ('pending','approved','removed')),
    ADD COLUMN moderated_by TEXT,
    ADD COLUMN moderated_at TIMESTAMPTZ;

UPDATE issue_proposals
   SET moderation_status = 'approved', moderated_by = 'migration-116', moderated_at = now();

CREATE INDEX idx_issue_proposals_moderation ON issue_proposals (moderation_status);

ALTER TABLE arguments
    ADD COLUMN moderated_by TEXT,
    ADD COLUMN moderated_at TIMESTAMPTZ;

-- Honour the stated retention for debates that already closed.
DELETE FROM argument_agreement_votes v
 USING arguments a, forum_threads ft
 WHERE a.id = v.argument_id AND ft.id = a.thread_id AND ft.status <> 'open';

DELETE FROM call_the_question_votes c
 USING forum_threads ft
 WHERE ft.id = c.thread_id AND ft.status <> 'open';

ALTER TABLE verification_records
    ADD COLUMN address_hash TEXT;            -- HMAC of the matched address; never the address

CREATE INDEX idx_verification_records_address_hash
    ON verification_records (address_hash, verified_at) WHERE address_hash IS NOT NULL;
