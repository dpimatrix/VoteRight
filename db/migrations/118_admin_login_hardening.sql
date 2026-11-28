-- Audit 2026-11-28, web H2 (and L11): admin sign-in was a single 6-digit TOTP
-- code with only a per-IP lockout. An attacker rotating source addresses needed
-- about 230,000 guesses for a 50% chance of a session, and a code that had just
-- been used could be replayed inside its 90-second window.
--
--   password_hash        a second secret (scrypt). An account without one can
--                        still sign in with its code, but lands on a "set your
--                        password" screen and can do nothing else until it has.
--   failed_logins,
--   locked_until         per-account back-off, kept in the database so a
--                        restart does not clear it.
--   last_totp_step       the last accepted 30-second step: a code is single-use.
--   sessions_valid_after signing out now invalidates every session issued
--                        before it, instead of only clearing the cookie.
ALTER TABLE admin_accounts
    ADD COLUMN password_hash TEXT,
    ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN locked_until TIMESTAMPTZ,
    ADD COLUMN last_totp_step BIGINT,
    ADD COLUMN sessions_valid_after TIMESTAMPTZ;
