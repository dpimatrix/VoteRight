import { headers } from "next/headers";
import { ipFromHeaders, networkKey } from "./requestContext";

/* Shared throttle for public write endpoints (audit 2026-11-28, M11/H3).
   Fixed-window counters in a process-local Map -- the app runs as a single
   Node process (docs/DEPLOY.md), the same assumption the admin login lockout
   already makes. A restart clears the counters, which is acceptable for a
   throttle whose job is to stop loops, not to be a ledger. */

export interface Bucket {
  count: number;
  windowStart: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = 0;

/** Pure decision: returns the new bucket and whether this hit is allowed. */
export function hit(entry: Bucket | undefined, now: number, max: number, windowMs: number): { bucket: Bucket; allowed: boolean } {
  if (!entry || now - entry.windowStart >= windowMs) return { bucket: { count: 1, windowStart: now }, allowed: true };
  const bucket = { count: entry.count + 1, windowStart: entry.windowStart };
  return { bucket, allowed: bucket.count <= max };
}

/** True when the caller is within the limit. `key` names the action and the
    subject, e.g. `verify:ip:203.0.113.9`. */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  if (now - lastSweep > 10 * 60_000) {
    lastSweep = now;
    for (const [k, b] of buckets) if (now - b.windowStart > 24 * 60 * 60_000) buckets.delete(k);
  }
  const { bucket, allowed } = hit(buckets.get(key), now, max, windowMs);
  buckets.set(key, bucket);
  return allowed;
}

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return ipFromHeaders((n) => h.get(n));
}

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** One call for the common case: limit by client network and, when known, by
    user. False when either limit is exceeded. Requests with no readable IP
    share one "unknown" bucket (only reachable if the origin is hit directly,
    bypassing Cloudflare). */
export async function allowRequest(
  action: string,
  opts: { userId?: string | null; perIp: number; perUser?: number; windowMs: number },
): Promise<boolean> {
  const ip = await clientIp();
  const ipOk = allow(`${action}:ip:${ip ? networkKey(ip) : "unknown"}`, opts.perIp, opts.windowMs);
  const userOk = opts.userId && opts.perUser ? allow(`${action}:u:${opts.userId}`, opts.perUser, opts.windowMs) : true;
  return ipOk && userOk;
}

export function tooMany(): Response {
  return Response.json({ error: "rate_limited" }, { status: 429, headers: { "retry-after": "60" } });
}
