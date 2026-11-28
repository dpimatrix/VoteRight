-- D1 CUTOVER (docs/DATA-OPS.md §0) — DESTRUCTIVE, run exactly once against the
-- production database, immediately followed by seed.prod.sql and
-- seed.roster-2026.sql:
--
--   psql "$NEON_URL" -f db/cutover-d1.sql
--   psql "$NEON_URL" -f db/seed.prod.sql
--   psql "$NEON_URL" -f db/seed.roster-2026.sql
--
-- Empties every data table (fictional pilot content) while preserving the
-- schema and the schema_migrations ledger. After this, production contains
-- real structure + real people only; db/seed.sql (fictional) is dev-only.

-- GUARD (audit 2026-11-28, db M12). This file was meant to run exactly once,
-- in July 2026, and it empties EVERY data table -- with CASCADE, so it also
-- takes every table added since (signed_actions, sessions, payments, ...).
-- It used to run the moment psql was pointed at it. It now refuses unless the
-- session has explicitly said so:
--
--   psql "$URL" -c "SET voteright.confirm_cutover = 'WIPE-ALL-DATA'" -f db/cutover-d1.sql
--   (the SET must be in the same session; with -c ... -f it is)
--
-- If you are reading this because a runbook told you to run this file against
-- production: stop. That step is done. The file is kept for history only.
DO $$
BEGIN
  IF current_setting('voteright.confirm_cutover', true) IS DISTINCT FROM 'WIPE-ALL-DATA' THEN
    RAISE EXCEPTION 'cutover-d1.sql deletes ALL data and was a one-time step (July 2026). Refusing to run. See the guard comment at the top of the file.';
  END IF;
END $$;

TRUNCATE
  jurisdictions, politicians, offices, election_cycles, races, race_incumbents,
  candidacies, topics, users, voter_priorities, citations, office_terms,
  politician_positions, topic_axes, position_codings, promises,
  promise_status_events, voting_records, independent_expenditure_committees,
  independent_expenditures, campaign_communications, endorsing_organizations,
  endorsements, commentator_inclusion_rules, commentators,
  commentator_status_events, commentator_qualifications, commentator_pieces,
  commentary_links, alignment_scores, integrity_flags,
  integrity_flag_status_events, integrity_flag_citations,
  accountability_pathways, accountability_campaigns,
  accountability_campaign_supports, issue_proposals, seconds,
  proposal_amendments, amendment_seconds, forum_threads,
  thread_reports, arguments, argument_citations, argument_ratings,
  argument_clusters, argument_agreement_votes, opinion_clusters,
  argument_claim_flags, ai_debate_runs, referenda, referendum_ballot_tokens,
  referendum_ballots, voter_mandates, mandate_commitments,
  verification_records, privacy_requests
CASCADE;
