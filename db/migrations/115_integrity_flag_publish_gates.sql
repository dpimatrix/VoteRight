-- Audit 2026-11-28, findings web H1 and db H5: the integrity-flag publish gate
-- was weaker than the docs say.
--
--   * CHECK (NOT published OR status <> 'open') allowed published = TRUE on a
--     'disputed' or 'dismissed' flag. Only an upheld flag may be public.
--   * Nothing required a published flag to have any evidence citation.
--   * The right-of-reply gate was a LIKE match on free-text notes
--     ('REPLY%', 'Right of reply sent%') that the same admin could type.
--
-- This migration tightens the CHECK, adds an evidence trigger, and gives the
-- event trail a typed step (event_type) plus the acting admin (actor).

-- 1. Typed workflow events + who recorded them.
ALTER TABLE integrity_flag_status_events
    ADD COLUMN event_type TEXT CHECK (event_type IN
        ('note','evidence','reply_requested','reply_received','resolved')),
    ADD COLUMN actor TEXT;

-- Backfill from the note prefixes the app wrote until now, so flags already
-- mid-workflow keep their reply-window clock.
UPDATE integrity_flag_status_events SET event_type = 'reply_requested'
 WHERE note LIKE 'Right of reply sent%';
UPDATE integrity_flag_status_events SET event_type = 'reply_received'
 WHERE note LIKE 'REPLY (right of reply):%';
UPDATE integrity_flag_status_events SET event_type = 'evidence'
 WHERE note LIKE 'Evidence attached:%';
UPDATE integrity_flag_status_events SET event_type = 'resolved'
 WHERE note LIKE 'Resolved:%';

-- 2. Unpublish anything that should never have been public: a flag that is not
--    upheld, or an upheld flag with no evidence row. This is the safe direction
--    (it hides a claim about a named person; it never reveals one). Each such
--    flag gets an event so the trail shows why.
INSERT INTO integrity_flag_status_events (integrity_flag_id, status, note, event_type, actor)
SELECT f.id, f.status,
       'Unpublished by migration 115: the publish gate now requires status = upheld and at least one linked citation.',
       'note', 'migration-115'
  FROM integrity_flags f
 WHERE f.published
   AND (f.status <> 'upheld'
        OR NOT EXISTS (SELECT 1 FROM integrity_flag_citations c WHERE c.integrity_flag_id = f.id));

UPDATE integrity_flags f SET published = FALSE
 WHERE f.published
   AND (f.status <> 'upheld'
        OR NOT EXISTS (SELECT 1 FROM integrity_flag_citations c WHERE c.integrity_flag_id = f.id));

-- 3. The tighter CHECK. The old one was unnamed, so find it by its definition.
DO $$
DECLARE c text;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'integrity_flags'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%published%'
  LOOP
    EXECUTE format('ALTER TABLE integrity_flags DROP CONSTRAINT %I', c);
  END LOOP;
END $$;

ALTER TABLE integrity_flags
    ADD CONSTRAINT integrity_flags_publish_gate CHECK (NOT published OR status = 'upheld');

-- 4. No publication without evidence.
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

-- 5. The evidence behind a published flag cannot be unlinked afterwards.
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
