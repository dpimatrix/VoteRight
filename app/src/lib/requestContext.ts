import { createHash } from "node:crypto";
import { isIP } from "node:net";

/* Where a request came from, for throttling and anomaly detection (audit
   2026-11-28, H4). Pure functions, no framework imports.

   Before this, every route hashed the RAW X-Forwarded-For header together with
   the User-Agent. Both are chosen by the client, so a script that changed its
   User-Agent on each request never shared a "context" with itself and the
   velocity check could not fire; and because proxies append to
   X-Forwarded-For, the value was usually a comma list that the geo lookup
   rejected. Now the context is the network the request really came from. */

/** The connecting client's IP: Cloudflare's own header first (its edge
    overwrites any client-sent value), then the first X-Forwarded-For hop.
    Null unless the value is one well-formed IP address. */
export function ipFromHeaders(get: (name: string) => string | null): string | null {
  const cf = get("cf-connecting-ip")?.trim();
  if (cf && isIP(cf)) return cf;
  const first = get("x-forwarded-for")?.split(",")[0]?.trim();
  return first && isIP(first) ? first : null;
}

/** Network-level key: an IPv4 address as is; an IPv6 address reduced to its
    /64, because one subscriber normally holds the whole /64 and per-address
    keys are trivial to rotate. */
export function networkKey(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

/** Digest of the network key only -- never the raw IP, and no client-chosen
    input. Null when the IP is unknown (nothing to correlate on). */
export function contextHashForIp(ip: string | null): string | null {
  if (!ip) return null;
  return createHash("sha256").update(`net|${networkKey(ip)}`).digest("base64url").slice(0, 24);
}

export function requestContextOf(request: Request): { ip: string | null; contextHash: string | null } {
  const ip = ipFromHeaders((n) => request.headers.get(n));
  return { ip, contextHash: contextHashForIp(ip) };
}
