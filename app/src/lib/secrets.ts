import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

/* Per-purpose keys derived from the one server secret (audit 2026-11-28, L7).
   Before this, ADMIN_SESSION_SECRET itself signed two unrelated token types
   (admin sessions and email-verification links). Each purpose now gets its
   own key, HMAC(secret, "voteright:<purpose>"), so a token or hash made for
   one purpose can never be valid for another. The admin session keeps using
   the raw secret so existing sessions stay valid. */

function rootSecret(): string | null {
  return process.env.ADMIN_SESSION_SECRET ?? process.env.NOTIFICATION_EMAIL_SECRET ?? null;
}

/** 32-byte key for a named purpose, or null when no server secret is set. */
export function purposeKey(purpose: string): Buffer | null {
  const root = rootSecret();
  if (!root) return null;
  return createHmac("sha256", root).update(`voteright:${purpose}`).digest();
}

/** Keyed hash for values we must compare but never store in the clear
    (session ids, street addresses, card fingerprints). In local dev with no
    secret configured a fixed dev key is used so the app still works. */
export function keyedHash(purpose: string, value: string): string {
  const key = purposeKey(purpose) ?? Buffer.from("voteright-dev-only-key");
  return createHmac("sha256", key).update(value).digest("base64url");
}

/* ── column encryption for secrets that must be read back (TOTP seeds, Stripe
   keys). AES-256-GCM; stored as "enc:v1:<iv>:<tag>:<ciphertext>" (base64url).
   A value without the prefix is treated as legacy plaintext, so existing rows
   keep working until they are next written. ── */
const ENC_PREFIX = "enc:v1:";

export function sealSecret(plain: string): string {
  const key = purposeKey("column-encryption");
  if (!key) return plain; // dev without a secret: nothing to encrypt with
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${ENC_PREFIX}${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${body.toString("base64url")}`;
}

export function openSecret(stored: string | null | undefined): string | null {
  if (stored == null) return null;
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  const key = purposeKey("column-encryption");
  if (!key) throw new Error("an encrypted secret is stored but no server secret is configured to open it");
  const [iv, tag, body] = stored.slice(ENC_PREFIX.length).split(":");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}

export function isSealed(stored: string | null | undefined): boolean {
  return !!stored && stored.startsWith(ENC_PREFIX);
}
