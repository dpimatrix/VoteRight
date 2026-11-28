import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { isSealed, openSecret, sealSecret } from "./secrets";

/* Admin auth, per-account + per-screen (2026-08-19 rewrite, migration 086).
   TOTP (RFC 6238, any authenticator app) is still the credential, but each
   admin now enrolls their OWN secret instead of sharing one process-wide
   ADMIN_TOTP_SECRET -- the previous flat isAdmin() yes/no gate had no way
   to represent "this admin sees only the payments screen." Session
   cookies carry the admin's id (HMAC-signed, so it can't be edited
   client-side to claim a different admin) rather than baking permissions
   into the cookie itself -- permissions are looked up fresh from the DB on
   every request, so revoking an admin's access to a screen takes effect
   immediately, not just after their session expires.

   Dev fallback (NODE_ENV !== 'production' only, unchanged from before):
   the ADMIN_TOKEN value logs in as a synthetic all-screens admin with zero
   setup required, so local dev keeps its existing friction-free path. */

const SESSION_COOKIE = "vr_admin_session";
const SESSION_HOURS = 12;
const DEV_SENTINEL = "dev";

/** Canonical list of admin screens, one key per /admin/* page. Deliberately
    NOT a DB CHECK constraint (see migration 086's comment) -- adding a new
    admin screen is a code change, not a migration. */
export const SCREEN_KEYS = [
  "disputes",
  "coding",
  "moderation",
  "anomalies",
  "payments",
  "subscriptions",
  "mandates",
  "accountability",
  "privacy",
  "positions",
  "transparency",
  "admin_accounts",
  "race_coverage",
  "priority_axes",
  "jurisdiction_demand",
] as const;
export type ScreenKey = (typeof SCREEN_KEYS)[number];
export const SCREEN_LABEL: Record<ScreenKey, string> = {
  disputes: "Integrity disputes",
  coding: "Position coding",
  moderation: "Argument moderation",
  anomalies: "Anomaly review",
  payments: "Payment verification",
  subscriptions: "Membership subscriptions",
  mandates: "Referenda & mandates",
  accountability: "Accountability campaigns",
  privacy: "Privacy requests",
  positions: "Vote → position coding",
  transparency: "Outside money & endorsements",
  admin_accounts: "Admin accounts",
  race_coverage: "Race coverage",
  priority_axes: "Priority topics & axes",
  jurisdiction_demand: "Jurisdiction demand",
};

/* ── base32 (RFC 4648, padding optional) ── */
export function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) throw new Error("invalid base32 character");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function base32Encode(buf: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 0x1f];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 0x1f];
  return out;
}

/** A fresh random base32 TOTP secret for a newly created admin account. */
export function generateTotpSecret(): string {
  const bytes = Buffer.from(randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""), "hex").subarray(0, 20);
  return base32Encode(bytes);
}

export function totpEnrollmentUri(secret: string, username: string): string {
  return `otpauth://totp/VoteRight%20Admin:${encodeURIComponent(username)}?secret=${secret}&issuer=VoteRight%20Admin`;
}

/* ── TOTP (RFC 6238, HMAC-SHA1, 30 s step, 6 digits) ── */
export function totpCode(secretBase32: string, timeMs: number): string {
  const counter = Math.floor(timeMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", base32Decode(secretBase32)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

/** The 30-second step a code matches (current step or one either side, for
    clock skew), or null. Returning the step lets the caller refuse a code
    that was already used (audit H2: no replay protection). */
export function totpMatchStep(secretBase32: string, code: string, timeMs = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  let matched: number | null = null;
  for (const skew of [0, -1, 1]) {
    const t = timeMs + skew * 30_000;
    const expected = Buffer.from(totpCode(secretBase32, t));
    const actual = Buffer.from(code);
    if (expected.length === actual.length && timingSafeEqual(expected, actual) && matched === null) {
      matched = Math.floor(t / 1000 / 30);
    }
  }
  return matched;
}

/** Accepts the current step and one step either side (clock skew). */
export function totpVerify(secretBase32: string, code: string, timeMs = Date.now()): boolean {
  return totpMatchStep(secretBase32, code, timeMs) !== null;
}

/* ── password (scrypt), the second secret added by the 2026-11-28 audit ── */
export const MIN_PASSWORD_LENGTH = 12;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password.normalize("NFKC"), salt, 64);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = scryptSync(password.normalize("NFKC"), Buffer.from(salt, "base64url"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Lock length after the Nth consecutive failure: nothing for the first four,
    then 15 minutes doubling up to 24 hours. Pure, unit-tested. */
export function lockoutMinutes(failures: number): number {
  if (failures < 5) return 0;
  return Math.min(15 * 2 ** (failures - 5), 24 * 60);
}

/* ── signed session: value = adminId.expiresAtMs.hmac(adminId.expiresAtMs) ── */
export function signAdminSession(adminId: string, expiresAtMs: number, secret: string): string {
  const payload = `${adminId}.${expiresAtMs}`;
  const sig = createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

/** Returns the adminId if the session is validly signed and unexpired, else null. */
export function verifyAdminSession(value: string, secret: string, nowMs = Date.now()): string | null {
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [adminId, expStr, sig] = parts;
  if (!adminId || !/^\d+$/.test(expStr) || Number(expStr) < nowMs) return null;
  const expected = createHmac("sha256", secret).update(`${adminId}.${expStr}`).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return adminId;
}

/* ── harness ── */
/** The dev shortcut (ADMIN_TOKEN login, synthetic all-screens admin) used to
    depend on NODE_ENV alone, so starting the app with `next dev` on a
    reachable host made cookie "vr_admin_session=dev" a full admin with no
    login (audit L12). It now also needs an explicit ALLOW_DEV_ADMIN=1. */
function devMode(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_ADMIN === "1";
}

export function authConfigured(): boolean {
  return Boolean(process.env.ADMIN_SESSION_SECRET);
}

export interface AdminSession {
  id: string;
  username: string;
  screens: Set<ScreenKey>;
  /** True for an account that signed in with its code but has no password
      yet. Such a session holds NO screens until a password is set. */
  mustSetPassword: boolean;
}

/** Verifies username + password + TOTP code against admin_accounts and mints
    a session cookie value, or null if refused. Production without
    ADMIN_SESSION_SECRET fails closed -- there's no secret to sign with.

    Audit 2026-11-28 (H2):
    - A password is required once the account has one. An account that has
      none yet (created before migration 118) signs in with its code alone,
      but only to set a password (see currentAdmin's mustSetPassword).
    - A code is single-use: its 30-second step must be newer than the last
      accepted one.
    - Per-account back-off. Failures count against the ACCOUNT only when the
      attacker is past the first secret: a wrong code after a correct
      password, or any wrong code on an account with no password yet. A wrong
      password alone never counts, so a stranger who merely knows a username
      cannot lock that admin out (the per-IP and global limits in the login
      route still apply to them). */
export async function loginWithCredentials(username: string, code: string, password = ""): Promise<string | null> {
  if (devMode() && username === "" && code === (process.env.ADMIN_TOKEN ?? "dev-admin")) {
    return DEV_SENTINEL;
  }
  if (!authConfigured()) return null; // production + unconfigured = locked
  const { rows } = await db().query(
    `SELECT id, totp_secret, password_hash, failed_logins, last_totp_step,
            (locked_until IS NOT NULL AND locked_until > now()) AS locked
       FROM admin_accounts WHERE username = $1 AND disabled_at IS NULL`,
    [username],
  );
  const acct = rows[0];
  if (!acct) {
    scryptSync(password, "voteright-no-such-user", 64); // comparable cost whether or not the account exists
    return null;
  }
  if (acct.locked) return null;
  if (acct.password_hash && !verifyPassword(password, acct.password_hash)) return null;

  const secret = openSecret(acct.totp_secret)!;
  const step = totpMatchStep(secret, code);
  const fresh = step !== null && (acct.last_totp_step === null || step > Number(acct.last_totp_step));
  if (!fresh) {
    const failures = Number(acct.failed_logins) + 1;
    const minutes = lockoutMinutes(failures);
    await db().query(
      `UPDATE admin_accounts SET failed_logins = $2,
              locked_until = CASE WHEN $3 > 0 THEN now() + make_interval(mins => $3) ELSE locked_until END
        WHERE id = $1`,
      [acct.id, failures, minutes],
    );
    if (minutes > 0) {
      // Best-effort alert to the admins who manage accounts; never blocks the response.
      void import("./adminNotify")
        .then(({ notifyAdmins }) =>
          notifyAdmins(
            "admin_accounts",
            "VoteRight admin: sign-in locked",
            `Admin account "${username}" was locked for ${minutes} minutes after ${failures} failed sign-in codes in a row. If this was not you, change that account's password and re-enroll its authenticator.`,
          ),
        )
        .catch(() => null);
    }
    return null;
  }
  await db().query(
    `UPDATE admin_accounts SET failed_logins = 0, locked_until = NULL, last_totp_step = $2,
            totp_secret = $3
      WHERE id = $1`,
    // A secret still stored in the clear is sealed on first successful use (audit L11).
    [acct.id, step, isSealed(acct.totp_secret) ? acct.totp_secret : sealSecret(secret)],
  );
  const exp = Date.now() + SESSION_HOURS * 3600_000;
  return signAdminSession(acct.id, exp, process.env.ADMIN_SESSION_SECRET!);
}

/** Set or change the signed-in admin's password. Changing an existing one
    needs the current password. */
export async function setOwnPassword(
  adminId: string,
  newPassword: string,
  currentPassword: string,
): Promise<"ok" | "too_short" | "wrong_current"> {
  if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 200) return "too_short";
  const { rows } = await db().query(`SELECT password_hash FROM admin_accounts WHERE id = $1 AND disabled_at IS NULL`, [adminId]);
  if (!rows[0]) return "wrong_current";
  if (rows[0].password_hash && !verifyPassword(currentPassword, rows[0].password_hash)) return "wrong_current";
  await db().query(`UPDATE admin_accounts SET password_hash = $2 WHERE id = $1`, [adminId, hashPassword(newPassword)]);
  return "ok";
}

/** Server-side sign-out: every session of this admin issued before now stops
    working (the cookie alone used to stay valid for up to 12 hours). */
export async function revokeSessions(adminId: string): Promise<void> {
  if (adminId === DEV_SENTINEL) return;
  await db().query(`UPDATE admin_accounts SET sessions_valid_after = now() WHERE id = $1`, [adminId]);
}

/** The logged-in admin, or null. Screens are read fresh from the DB every
    call (not cached in the cookie) so a revoked grant takes effect on the
    next request, not just the next login. */
export async function currentAdmin(): Promise<AdminSession | null> {
  const store = await cookies();
  const session = store.get(SESSION_COOKIE)?.value;
  if (!session) return null;

  if (session === DEV_SENTINEL) {
    if (!devMode()) return null;
    return { id: DEV_SENTINEL, username: "dev", screens: new Set(SCREEN_KEYS), mustSetPassword: false };
  }
  if (!authConfigured()) return null;
  const adminId = verifyAdminSession(session, process.env.ADMIN_SESSION_SECRET!);
  if (!adminId) return null;

  if (!/^[0-9a-f-]{36}$/i.test(adminId)) return null;
  const { rows: accountRows } = await db().query(
    `SELECT username, password_hash IS NULL AS no_password, sessions_valid_after
       FROM admin_accounts WHERE id = $1 AND disabled_at IS NULL`,
    [adminId],
  );
  if (!accountRows[0]) return null; // account deleted/disabled since the session was minted
  // Signed out (or revoked) since this session was issued?
  const issuedAt = Number(session.split(".")[1]) - SESSION_HOURS * 3600_000;
  const validAfter = accountRows[0].sessions_valid_after as Date | null;
  if (validAfter && issuedAt < new Date(validAfter).getTime()) return null;
  if (accountRows[0].no_password) {
    return { id: adminId, username: accountRows[0].username, screens: new Set<ScreenKey>(), mustSetPassword: true };
  }
  const { rows: screenRows } = await db().query(`SELECT screen_key FROM admin_screen_access WHERE admin_id = $1`, [adminId]);
  return { id: adminId, username: accountRows[0].username, screens: new Set(screenRows.map((r) => r.screen_key)), mustSetPassword: false };
}

/** True if ANY admin is logged in, regardless of what they can see --
    gates the admin layout shell (nav chrome, sign-out button) itself, not
    any individual screen's content. */
export async function isAdmin(): Promise<boolean> {
  return (await currentAdmin()) !== null;
}

/** The real per-screen gate every admin page/route should check. */
export async function hasAdminAccess(screen: ScreenKey): Promise<boolean> {
  const admin = await currentAdmin();
  return admin ? admin.screens.has(screen) : false;
}

export function sessionCookieName(): string {
  return SESSION_COOKIE;
}

export function sessionMaxAgeSeconds(): number {
  return SESSION_HOURS * 3600;
}

/* ── admin account management (all callers must gate on
   hasAdminAccess("admin_accounts") themselves -- these are trusted lib
   functions, same convention as every other admin mutation in this app) ── */

export interface AdminAccountRow {
  id: string;
  username: string;
  email: string | null;
  screens: ScreenKey[];
  createdAt: string;
  disabled: boolean;
}

export async function listAdminAccounts(): Promise<AdminAccountRow[]> {
  const { rows } = await db().query(
    `SELECT a.id, a.username, a.email, a.created_at::date::text AS created_at, a.disabled_at IS NOT NULL AS disabled,
            COALESCE(array_agg(s.screen_key) FILTER (WHERE s.screen_key IS NOT NULL), '{}') AS screens
       FROM admin_accounts a
       LEFT JOIN admin_screen_access s ON s.admin_id = a.id
      GROUP BY a.id
      ORDER BY a.username`,
  );
  return rows.map((r) => ({
    id: r.id, username: r.username, email: r.email, createdAt: r.created_at, disabled: r.disabled, screens: r.screens as ScreenKey[],
  }));
}

/** New account, zero screens granted by default -- an admin creating
    another admin must explicitly opt them into each screen, never inherits
    the creator's own access. Returns the enrollment URI to show ONCE (the
    secret itself is never displayed again after this). */
export async function createAdminAccount(username: string): Promise<{ id: string; enrollmentUri: string }> {
  const secret = generateTotpSecret();
  const { rows } = await db().query(`INSERT INTO admin_accounts (username, totp_secret) VALUES ($1, $2) RETURNING id`, [username, sealSecret(secret)]);
  return { id: rows[0].id as string, enrollmentUri: totpEnrollmentUri(secret, username) };
}

export async function setScreenAccess(adminId: string, screen: ScreenKey, granted: boolean): Promise<void> {
  if (granted) {
    await db().query(`INSERT INTO admin_screen_access (admin_id, screen_key) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [adminId, screen]);
  } else {
    await db().query(`DELETE FROM admin_screen_access WHERE admin_id = $1 AND screen_key = $2`, [adminId, screen]);
  }
}

/** Alert destination only -- NOT a login credential (TOTP stays the only
    way in). Nullable/self-managed, same "opt-in, no silent default" as
    the voter-side notification_email column. Basic shape validation only
    (this is an operator typing their own address, not adversarial user
    input); pass null to clear it. */
export async function setAdminEmail(adminId: string, email: string | null): Promise<{ ok: boolean }> {
  if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false };
  await db().query(`UPDATE admin_accounts SET email = $2 WHERE id = $1`, [adminId, email]);
  return { ok: true };
}

/** Soft-disable -- an existing session for this admin stops working on its
    NEXT request (currentAdmin() re-checks disabled_at every call, never
    just once at login), not just after their session would have expired
    naturally. */
export async function setAdminDisabled(adminId: string, disabled: boolean): Promise<void> {
  await db().query(`UPDATE admin_accounts SET disabled_at = ${disabled ? "now()" : "NULL"} WHERE id = $1`, [adminId]);
}
