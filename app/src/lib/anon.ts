import { cookies, headers } from "next/headers";
import { createHash, randomUUID } from "node:crypto";
import { db } from "./db";
import { isUuid } from "./validate";

const COOKIE = "vr_uid";
// Native clients carry the same anon identity in this header instead of a
// cookie, minted via POST /api/mobile/session.
const SESSION_HEADER = "x-voteright-session";

/* Sessions (audit 2026-11-28, web M10 + mobile H1/M1; migration 120).

   The session id is the visitor's only credential. It used to be stored in
   the clear (users.auth_id = 'anon:<id>'), never expired and could not be
   revoked. Now:
     - only a SHA-256 of the id is stored (user_sessions.session_hash);
     - an id must be a UUID -- the format the server mints -- or it is ignored;
     - a session can be revoked ("sign out of this device"), and one unused
       for SESSION_IDLE_DAYS stops working;
     - one user can hold several sessions, so recovering an identity on a new
       device issues that device its OWN new id instead of handing the
       original one back out.
   The cookie lasts a year and is refreshed by use. */

export const SESSION_IDLE_DAYS = 400;

export function sessionHash(sessionId: string): string {
  return "h:" + createHash("sha256").update(sessionId, "utf8").digest("hex");
}

async function headerSessionId(): Promise<string | null> {
  const h = await headers();
  return h.get(SESSION_HEADER);
}

/** The session id this request presents. The app's header wins over a cookie
    (audit, mobile M1): the native fetch does keep a cookie jar, and when the
    two disagreed the server used to pick the cookie, splitting one person
    across two identities. */
async function presentedSessionId(): Promise<string | null> {
  const header = await headerSessionId();
  if (header) return header;
  const store = await cookies();
  return store.get(COOKIE)?.value ?? null;
}

/** Resolve a session id to its user. Returns null for a malformed, revoked or
    expired id. With `create`, an id the server has never seen becomes a new
    anonymous user (that is how a freshly minted id is first registered). */
export async function resolveSession(sessionId: string, create: boolean): Promise<string | null> {
  if (!isUuid(sessionId)) return null;
  const hash = sessionHash(sessionId);
  const found = await db().query(
    `SELECT user_id, revoked_at IS NOT NULL AS revoked,
            last_seen_at < now() - make_interval(days => $2) AS expired,
            last_seen_at < now() - interval '1 day' AS stale
       FROM user_sessions WHERE session_hash = $1`,
    [hash, SESSION_IDLE_DAYS],
  );
  if (found.rows[0]) {
    if (found.rows[0].revoked || found.rows[0].expired) return null;
    if (found.rows[0].stale) await db().query(`UPDATE user_sessions SET last_seen_at = now() WHERE session_hash = $1`, [hash]);
    return found.rows[0].user_id as string;
  }
  // A session from before migration 120 that the migration did not move
  // (belt and braces): adopt it into the new table and drop the clear value.
  const legacy = await db().query(
    `UPDATE users SET auth_id = 'user:' || id WHERE auth_id = $1 RETURNING id`,
    [`anon:${sessionId}`],
  );
  if (legacy.rows[0]) {
    await db().query(
      `INSERT INTO user_sessions (session_hash, user_id) VALUES ($1, $2) ON CONFLICT (session_hash) DO NOTHING`,
      [hash, legacy.rows[0].id],
    );
    return legacy.rows[0].id as string;
  }
  if (!create) return null;
  // No default residence -- a new visitor's jurisdiction is unknown until
  // they verify a real address (verifyAddress in debates.ts).
  const created = await db().query(
    `WITH new_user AS (
       INSERT INTO users (auth_id, residence_jurisdiction_id)
       VALUES ('user:' || gen_random_uuid(), NULL) RETURNING id
     )
     INSERT INTO user_sessions (session_hash, user_id)
     SELECT $1, id FROM new_user
     ON CONFLICT (session_hash) DO NOTHING
     RETURNING user_id`,
    [hash],
  );
  if (created.rows[0]) return created.rows[0].user_id as string;
  // Lost a race with a parallel first request for the same id.
  const again = await db().query(`SELECT user_id FROM user_sessions WHERE session_hash = $1 AND revoked_at IS NULL`, [hash]);
  return (again.rows[0]?.user_id as string | undefined) ?? null;
}

const COOKIE_OPTS = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 60 * 60 * 24 * 365, path: "/" };

/** Read the visitor's identity without creating anything. */
export async function currentUserId(): Promise<string | null> {
  const anon = await presentedSessionId();
  if (!anon) return null;
  return resolveSession(anon, false);
}

/** §9 gate: returns the user id only if address-verified (or better); null otherwise. */
export async function verifiedUserId(): Promise<string | null> {
  const { userTier } = await import("./debates");
  const userId = await currentOrNewUserId();
  const tier = await userTier(userId);
  return tier === "unverified" ? null : userId;
}

/** Identity recovery (see signing.ts's ownerOfValidKey()): gives THIS device a
    session on an existing user. A brand-new session id is minted for it --
    recovery adds a device, it does not reveal or reuse any other device's id,
    and other devices keep working. The id is set as a cookie on the web;
    a native caller gets it back in the response body to store itself. */
export async function adoptIdentity(targetUserId: string, opts: { setCookie: boolean } = { setCookie: true }): Promise<string> {
  const { rows } = await db().query(`SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL`, [targetUserId]);
  if (!rows[0]) throw new Error("target user has no recoverable identity");
  const anonId = randomUUID();
  await db().query(`INSERT INTO user_sessions (session_hash, user_id) VALUES ($1, $2)`, [sessionHash(anonId), targetUserId]);
  if (opts.setCookie) {
    const store = await cookies();
    store.set(COOKIE, anonId, COOKIE_OPTS);
  }
  return anonId;
}

/** "Sign out of this device": the presented session stops working. With
    `everywhere`, every session of the same user is revoked. Returns false
    when there was no valid session to revoke. */
export async function revokeCurrentSession(everywhere = false): Promise<boolean> {
  const anon = await presentedSessionId();
  if (!anon || !isUuid(anon)) return false;
  const res = everywhere
    ? await db().query(
        `UPDATE user_sessions SET revoked_at = now()
          WHERE revoked_at IS NULL
            AND user_id = (SELECT user_id FROM user_sessions WHERE session_hash = $1 AND revoked_at IS NULL)`,
        [sessionHash(anon)],
      )
    : await db().query(`UPDATE user_sessions SET revoked_at = now() WHERE session_hash = $1 AND revoked_at IS NULL`, [sessionHash(anon)]);
  try {
    (await cookies()).delete(COOKIE);
  } catch {
    // not settable from this context
  }
  return (res.rowCount ?? 0) > 0;
}

/** Debate-participation gate (2026-08-19): stricter than verifiedUserId()
    above -- requires the payment-as-verification tier specifically
    (migration 085), not just an address. Scoped to debate actions only
    (second/argue/ctq/agree/debate creation) per the owner's original "to
    enter the debate" framing -- referenda and accountability-campaign
    routes deliberately keep using the plain verifiedUserId() gate above,
    unchanged. */
export async function paymentVerifiedUserId(): Promise<string | null> {
  const { userTier } = await import("./debates");
  const userId = await currentOrNewUserId();
  const tier = await userTier(userId);
  return tier === "payment_verified" ? userId : null;
}

/** Route-handler variant: mint a session if there is no valid one.
 *  A request carrying the native session header never gets a cookie minted --
 *  that client manages its own identity (see /api/mobile/session). If its
 *  header id is revoked or malformed it gets a throwaway identity for this
 *  one request and must call /api/mobile/session for a new id. */
export async function currentOrNewUserId(): Promise<string> {
  const presented = await presentedSessionId();
  if (presented) {
    const userId = await resolveSession(presented, true);
    if (userId) return userId;
  }
  const anon = randomUUID();
  if (!(await headerSessionId())) {
    // Next.js only allows cookies().set() from a Server Action or Route
    // Handler, and throws from a plain page render (found live 2026-08-24).
    // This function is called from both; a cookie-less visitor who lands on
    // a page first still gets a working id for this one render, and it is
    // persisted on their next request that IS a Route Handler.
    try {
      (await cookies()).set(COOKIE, anon, COOKIE_OPTS);
    } catch {
      // Not settable from this render context -- see comment above.
    }
  }
  return (await resolveSession(anon, true))!;
}

/** Read-only form of verifiedUserId() for pages and GET handlers: never mints
    an identity. A page render cannot persist a cookie, so the minting variant
    created a brand-new user row on every cookie-less page view (crawlers
    included) -- audit 2026-11-28, M11. */
export async function existingVerifiedUserId(): Promise<string | null> {
  const { userTier } = await import("./debates");
  const userId = await currentUserId();
  if (!userId) return null;
  return (await userTier(userId)) === "unverified" ? null : userId;
}
