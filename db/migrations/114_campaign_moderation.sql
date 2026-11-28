-- Audit 2026-11-28, finding C1 (critical): an accountability campaign's free
-- text went public the moment it was created -- including on the named
-- politician's own profile page -- with no review, no required source and no
-- way for an admin to take it down. That is the uncited-claim-about-a-named-
-- person exposure ARCHITECTURE.md 2.3 says must never happen.
--
-- Campaigns now carry a moderation state. New rows start 'pending' (visible
-- to the author only) until an admin approves; 'removed' hides a campaign
-- from everyone. The app filters every public query on this column.
--
-- Existing rows: reform (charter_or_law_change) campaigns name no person and
-- are grandfathered as approved. Campaigns that name a politician were never
-- reviewed, so they go back to 'pending' and must be approved in
-- /admin/accountability (approval needs at least one source link).

ALTER TABLE accountability_campaigns
    ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (moderation_status IN ('pending','approved','removed')),
    ADD COLUMN moderated_by TEXT,            -- admin username that made the decision
    ADD COLUMN moderated_at TIMESTAMPTZ;

UPDATE accountability_campaigns
   SET moderation_status = 'approved', moderated_by = 'migration-114', moderated_at = now()
 WHERE target_type = 'charter_or_law_change';

CREATE INDEX idx_accountability_campaigns_moderation
    ON accountability_campaigns (moderation_status);
