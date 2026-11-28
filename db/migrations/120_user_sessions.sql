-- Audit 2026-11-28, web M10 and mobile H1/M1.
--
-- A visitor's session id (cookie on the web, header in the app) was the only
-- credential, and it was stored in the clear as users.auth_id = 'anon:<id>'.
-- Anyone able to read that table -- a backup file, SQL access -- could act as
-- every user. It also never expired and could not be revoked: there was no
-- "sign out", and identity recovery handed the ORIGINAL id back out.
--
-- Sessions now live in their own table, stored only as a SHA-256 of the id
-- (the id is a random UUID, so the hash cannot be reversed by guessing). One
-- user can hold several sessions (phone + browser); each can be revoked, and
-- a session unused for 400 days stops working.
--
-- DEPLOY NOTE: stop the app, run this migration, start the new build. Between
-- this migration and the restart, the OLD build would not find anyone's
-- session and would hand every active visitor a fresh, empty identity.

CREATE TABLE user_sessions (
    session_hash  TEXT PRIMARY KEY,            -- 'h:' || hex(sha256(session id)); never the id itself
    user_id       UUID NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at    TIMESTAMPTZ
);
CREATE INDEX idx_user_sessions_user ON user_sessions (user_id);

-- Move every existing anonymous identity over, then remove the clear value.
INSERT INTO user_sessions (session_hash, user_id, created_at)
SELECT 'h:' || encode(sha256(convert_to(substr(auth_id, 6), 'UTF8')), 'hex'), id, created_at
  FROM users
 WHERE auth_id LIKE 'anon:%'
ON CONFLICT (session_hash) DO NOTHING;

UPDATE users SET auth_id = 'user:' || id WHERE auth_id LIKE 'anon:%';
