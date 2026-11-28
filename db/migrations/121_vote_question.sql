-- Audit 2026-11-28, db M8: the vote ingesters stored who voted yea or nay, but
-- not WHAT the vote was on. A roll call tied to a bill can be final passage,
-- but also a motion to table, a motion to recommit, cloture, an amendment or
-- a rule vote. The coding queue then drafted "Voted for Bill X" for any yea,
-- so a legislator who voted to KILL a bill could be shown as supporting it.
--
--   vote_question  the question as the source states it ("On Passage",
--                  "On the Cloture Motion", "Third reading"...). NULL for rows
--                  ingested before this migration and for sources that do not
--                  give one (the county bill-vote feed, where every row is a
--                  vote on the bill itself).
--   chamber        'house' | 'senate' | 'upper' | 'lower' | NULL
--
-- Rows already in the table keep NULL. The model-draft step
-- (db/suggest-codings.mjs) now only drafts from passage-type questions.
ALTER TABLE voting_records
    ADD COLUMN vote_question TEXT,
    ADD COLUMN chamber TEXT;
