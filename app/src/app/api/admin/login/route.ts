import { redirectTo } from "@/lib/redirect";
import { cookies } from "next/headers";
import { loginWithCredentials, sessionCookieName, sessionMaxAgeSeconds } from "@/lib/adminAuth";
import { type Attempt, clientIpFromHeaders, isLockedOut, recordFailure, shouldSweep } from "@/lib/loginRateLimit";
import { allow } from "@/lib/rateLimit";

/* Audit 2026-11-28 (H2). The per-IP lockout below is easy to spread across
   many addresses, so three more layers were added: a password as a second
   secret, per-account back-off and single-use codes (all in
   loginWithCredentials), and this global ceiling on failed sign-ins from
   anywhere. 40 failures in 15 minutes is far above anything real admins
   produce and far below what guessing needs. */
const GLOBAL_FAILURES = 40;
const GLOBAL_WINDOW_MS = 15 * 60_000;
let globalFailures = { count: 0, windowStart: 0 };
function globalLocked(now: number): boolean {
  if (now - globalFailures.windowStart > GLOBAL_WINDOW_MS) globalFailures = { count: 0, windowStart: now };
  return globalFailures.count >= GLOBAL_FAILURES;
}

/* Real per-IP lockout (added 2026-08-15), replacing a per-request delay that
   only throttled SEQUENTIAL attempts — a concurrent burst paid the same 1s
   delay in parallel, so enough concurrency could still work through a good
   chunk of a TOTP code's ~90s validity window (10^6 possible codes) before
   it rotated. Module-level Map, not a DB table — this is the only place in
   the app that needs this, and losing it on a restart (a deploy event, not
   something an attacker controls) is fine. Lockout is per-IP, not per-
   username, on purpose -- a per-username lockout would let an attacker
   lock a real admin out just by guessing their username wrong on purpose. */
const attempts = new Map<string, Attempt>();

export async function POST(request: Request) {
  const ip = clientIpFromHeaders((name) => request.headers.get(name));
  const now = Date.now();
  for (const [k, a] of attempts) if (shouldSweep(a, now)) attempts.delete(k); // bound the map's growth over a long process lifetime

  if (globalLocked(now) || !allow(`admin-login-burst:${ip}`, 10, 60_000, now)) {
    await new Promise((r) => setTimeout(r, 1000));
    return redirectTo("/admin?login=wait", request);
  }

  if (isLockedOut(attempts.get(ip), now)) {
    // Locked out — don't even look at what a locked-out IP submits.
    await new Promise((r) => setTimeout(r, 1000));
    return redirectTo("/admin", request);
  }

  const form = await request.formData();
  const username = String(form.get("username") ?? "").trim();
  const code = String(form.get("token") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const session = await loginWithCredentials(username.slice(0, 100), code.slice(0, 64), password.slice(0, 200));

  if (session) {
    attempts.delete(ip); // a successful login clears any prior failure count
    const store = await cookies();
    store.set(sessionCookieName(), session, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: sessionMaxAgeSeconds(),
    });
  } else {
    attempts.set(ip, recordFailure(attempts.get(ip), now));
    globalFailures.count++;
    await new Promise((r) => setTimeout(r, 1000)); // keep the existing per-attempt cost too
  }
  return redirectTo("/admin", request);
}
