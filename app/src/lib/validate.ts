/* Small input checks shared by route handlers and lib writers (audit 2026-11-28).
   Pure functions, unit-tested. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** A user-supplied source link: must parse, be https, have a real host, and stay
    under 2,000 characters. Returns the normalized URL, or null when unusable. */
export function httpsUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s.length > 2000) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (!u.hostname.includes(".") || u.username || u.password) return null;
  return u.toString();
}

/** Host of a URL already validated by httpsUrl ("www." dropped) -- the only
    publisher label this app derives for a user-supplied link. */
export function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

/** A same-site path for post-action redirects: one leading slash, no scheme,
    no "//host", no backslashes. Anything else falls back. */
export function safeBackPath(v: unknown, fallback: string): string {
  if (typeof v !== "string") return fallback;
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\") || /[\r\n]/.test(v)) return fallback;
  return v;
}

/** Trim and cap free text. */
export function capText(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}
