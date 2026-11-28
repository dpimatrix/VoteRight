-- Audit 2026-11-28, web M1 and H3 (and mobile M2).
--
-- 1. One card or bank account could verify any number of identities, and a
--    refund or chargeback never removed payment_verified. Each verification
--    payment now records a keyed hash of Stripe's payment-method fingerprint
--    (never the card itself). A third identity on the same payment method is
--    held for an admin instead of being promoted (two are allowed without
--    review: partners commonly share a card).
--
-- 2. The anomaly log only knew four actions. Campaign support and payment
--    verification are now watched too, and 'thread_report' -- which the app has
--    been writing since migration 093 -- is in the documented list.
--    A new reason, 'shared_payment_method', marks a held payment.

ALTER TABLE payment_verifications
    ADD COLUMN method_fingerprint_hash TEXT,   -- HMAC of Stripe's card/bank fingerprint
    ADD COLUMN hold_reason TEXT,               -- set when a succeeded payment did NOT promote the user
    ADD COLUMN released_by TEXT,               -- admin who released a held payment
    ADD COLUMN released_at TIMESTAMPTZ;

CREATE INDEX idx_payment_verifications_fingerprint
    ON payment_verifications (method_fingerprint_hash) WHERE method_fingerprint_hash IS NOT NULL;

-- The CHECKs on the two anomaly tables are unnamed; find them by definition.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
     WHERE conrelid IN ('action_context_log'::regclass, 'anomaly_flags'::regclass)
       AND contype = 'c'
       AND (pg_get_constraintdef(oid) ILIKE '%action_type%' OR pg_get_constraintdef(oid) ILIKE '%ip_velocity%')
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $$;

ALTER TABLE action_context_log
    ADD CONSTRAINT action_context_log_action_type_check CHECK (action_type IN
        ('address_verification','second','call_the_question','thread_report','referendum_ballot',
         'accountability_support','payment_verification'));
ALTER TABLE anomaly_flags
    ADD CONSTRAINT anomaly_flags_action_type_check CHECK (action_type IN
        ('address_verification','second','call_the_question','thread_report','referendum_ballot',
         'accountability_support','payment_verification'));
ALTER TABLE anomaly_flags
    ADD CONSTRAINT anomaly_flags_reason_check CHECK (reason IN
        ('ip_velocity','geo_mismatch','shared_payment_method'));
