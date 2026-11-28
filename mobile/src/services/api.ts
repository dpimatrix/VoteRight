import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, UploadType } from "expo-file-system";
import { API_URL } from "../constants/Config";

const SESSION_KEY = "voteright_session_id";
const SESSION_HEADER = "X-VoteRight-Session";

/* Where the session id lives (audit 2026-11-28, mobile H1).

   The session id is this install's ONLY credential -- whoever holds it can
   act as the user. It used to sit in plain AsyncStorage: unencrypted, and
   included in device backups and device-to-device transfers. It now lives in
   expo-secure-store (iOS Keychain / Android Keystore), the same place the
   signing key already was. AsyncStorage remains only as (a) the one-time
   source for migrating an existing install, and (b) the fallback where
   SecureStore does not exist (the web build, or an old binary without the
   native module -- same lazy-import caution as lib/signing.ts).

   Side effect worth knowing: on iPhone the Keychain survives an uninstall,
   so a reinstall now comes back as the SAME identity instead of a new one
   that still held the old identity's signing key (the cause of every signed
   action being rejected after a reinstall -- audit H2). */
async function secureStore(): Promise<typeof import("expo-secure-store") | null> {
  try {
    const mod = await import("expo-secure-store");
    return (await mod.isAvailableAsync()) ? mod : null;
  } catch {
    return null;
  }
}

async function loadStoredSession(): Promise<string | null> {
  const S = await secureStore();
  if (S) {
    try {
      const v = await S.getItemAsync(SESSION_KEY);
      if (v) return v;
    } catch {
      // fall through to the legacy location
    }
  }
  const legacy = await AsyncStorage.getItem(SESSION_KEY).catch(() => null);
  if (legacy && S) {
    // One-time migration: copy across, then remove the plain copy.
    try {
      await S.setItemAsync(SESSION_KEY, legacy);
      await AsyncStorage.removeItem(SESSION_KEY);
    } catch {
      // keep the legacy copy; try again next launch
    }
  }
  return legacy;
}

async function storeSession(sid: string | null): Promise<void> {
  const S = await secureStore();
  try {
    if (S) {
      if (sid) await S.setItemAsync(SESSION_KEY, sid);
      else await S.deleteItemAsync(SESSION_KEY);
      await AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
      return;
    }
  } catch {
    // fall through
  }
  if (sid) await AsyncStorage.setItem(SESSION_KEY, sid).catch(() => {});
  else await AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
}

let currentSessionId: string | null = null;

const persistSessionId = (sid: string) => {
  currentSessionId = sid;
  void storeSession(sid);
};

/** Listeners told when this install's identity changed underneath it (the
    server replaced a revoked or expired session, or the user reset it).
    lib/signing.ts uses this to drop a signing key that belongs to the
    identity that is gone. */
type IdentityListener = () => void | Promise<void>;
const identityListeners: IdentityListener[] = [];
export const onIdentityReplaced = (cb: IdentityListener) => {
  identityListeners.push(cb);
};
async function announceIdentityReplaced() {
  for (const cb of identityListeners) {
    try {
      await cb();
    } catch {
      // a listener failing must never block sign-out
    }
  }
}

/** Identity recovery (2026-08-24) -- overwrites the current session id with
 *  a recovered one, e.g. after signing.ts's importEncryptedBackup() finds
 *  the restored key belongs to a different, already-existing identity than
 *  this fresh install's own session (mirrors web's adoptIdentity() in
 *  anon.ts, which re-points a cookie the same way). Exported rather than
 *  reusing persistSessionId directly so callers can't casually overwrite
 *  the session id for any other reason -- this name says what it's for. */
export const adoptSessionId = persistSessionId;

// Resolves once any stored session id has been loaded from AsyncStorage.
let sessionReadyResolve!: () => void;
export const sessionReady: Promise<void> = new Promise((resolve) => {
  sessionReadyResolve = resolve;
});

loadStoredSession()
  .then((sid) => {
    if (sid) currentSessionId = sid;
  })
  .catch(() => {})
  .finally(() => sessionReadyResolve());

// Real bug found live (2026-09-13): reported as "Pay to Verify shows as if
// I'd never paid" after a cold start (phone restart, not just backgrounding)
// -- was a synchronous `!!currentSessionId` check, identical to this
// module's own get()/post()/ensureSession() BEFORE this fix except for one
// thing: it never awaited sessionReady first. Every single one of this
// project's 16 call sites follows the exact same
// `if (!hasSession()) await ensureSession()` shape, so on a true cold
// start, if a screen's focus effect fires before the AsyncStorage read
// above finishes (a real race, not hypothetical -- effects can fire
// within a render pass well before a native-bridge round trip settles),
// hasSession() incorrectly reported false, ensureSession() minted a
// BRAND NEW anonymous identity, and that new session id overwrote the
// real, already-verified one in both memory and AsyncStorage --
// silently orphaning payment_verified/address_verified status,
// priorities, and debate history, exactly the "reinstall-wipes-you" class
// of gap the identity-backup feature was built to solve, except triggered
// by a plain restart instead of a reinstall. Now async and gated on the
// same sessionReady every other function here already waits on, so it can
// never answer before the real persisted value has actually loaded.
export const hasSession = async (): Promise<boolean> => {
  await sessionReady;
  return !!currentSessionId;
};

const getHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (currentSessionId) headers[SESSION_HEADER] = currentSessionId;
  return headers;
};

/** Mints an anonymous identity on first launch, or re-confirms an existing one.
 *  Mirrors VoteRight's web anon-voter cookie (see app/src/lib/anon.ts) — this is
 *  the native equivalent, since a native fetch client has no cookie jar. */
/* Audit 2026-11-28 (mobile M6): this had no status check (an HTML error page
   or a 5xx stored "undefined" as the session), no timeout (every screen's
   first load could hang on it), and no de-duplication (on a fresh install
   the push registration and each screen called it in parallel and minted
   several identities, the last one winning). One request in flight at a
   time now; everyone awaits the same promise. */
let ensureInFlight: Promise<string> | null = null;
export const ensureSession = (): Promise<string> => {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = (async () => {
    await sessionReady;
    const hadSession = currentSessionId;
    const res = await raceTimeout(
      fetch(`${API_URL}/api/mobile/session`, { method: "POST", headers: getHeaders(), credentials: "omit" }),
      15000,
      "POST /api/mobile/session",
    );
    if (!res.ok) throw new ApiError("POST", "/api/mobile/session", res.status, await parseBodyBestEffort(res));
    const data = (await res.json()) as { sessionId?: unknown };
    if (typeof data.sessionId !== "string" || !data.sessionId) throw new Error("session bootstrap returned no session id");
    persistSessionId(data.sessionId);
    // The server answered with a DIFFERENT id: ours was revoked, expired or
    // deleted. Whatever belonged to the old identity on this device goes.
    if (hadSession && hadSession !== data.sessionId) await announceIdentityReplaced();
    return data.sessionId;
  })().finally(() => {
    ensureInFlight = null;
  });
  return ensureInFlight;
};

/** Called once at app start: confirms the stored session with the server, so
    an identity that was deleted or signed out elsewhere is noticed now rather
    than through a string of unexplained refusals. Never throws. */
export const revalidateSession = async (): Promise<void> => {
  try {
    await sessionReady;
    if (currentSessionId) await ensureSession();
  } catch {
    // offline at launch is normal; the next request will try again
  }
};

/** "Sign out of this device" (audit H1): tells the server to stop accepting
    this session (everywhere = every device of this identity), then forgets
    it locally. The next request mints a fresh anonymous identity. */
export const resetIdentity = async (everywhere = false): Promise<void> => {
  await sessionReady;
  if (currentSessionId) {
    try {
      await raceTimeout(
        fetch(`${API_URL}/api/mobile/session${everywhere ? "?everywhere=1" : ""}`, {
          method: "DELETE",
          headers: getHeaders(),
          credentials: "omit",
        }),
        15000,
        "DELETE /api/mobile/session",
      );
    } catch {
      // Could not reach the server: still clear this device. The old session
      // then only expires by idleness -- the caller tells the user.
    }
  }
  currentSessionId = null;
  await storeSession(null);
  await announceIdentityReplaced();
};

const withTimeout = (ms: number) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timeoutId) };
};

export class TimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} timed out after ${ms}ms`);
  }
}

/** Real bug found live (2026-09-13): the Matches screen hung indefinitely on
 *  every device tested, mobile-only -- the identical /api/matches request
 *  from the web app never hangs, and the backend itself has no loop/external
 *  call that could explain an unbounded wait, so this isn't a slow query.
 *  Root cause: fetch has two distinct await points -- headers arriving vs.
 *  the body being read/parsed -- and calling AbortController.abort() only
 *  reliably rejects the FIRST one. Aborting while res.json() is still
 *  reading the body is a documented gap in fetch polyfills that aren't
 *  fully spec-compliant, and expo/fetch (the global fetch this project is
 *  already on, and already known to have its own quirks -- see the
 *  FormData comment on uploadMedia below) is a strong candidate: withTimeout
 *  above calls controller.abort() at 15s regardless of which phase the
 *  request is in, and /api/matches (four DB queries, more data than
 *  /api/races) is realistically the one likely to still be mid-body-read
 *  right when that timer fires -- landing exactly in the gap where the
 *  abort neither cancels the request nor rejects the promise, so the
 *  caller waits forever either way. This doesn't depend on abort() actually
 *  working: the timer here is independent of the request promise, so the
 *  caller's own promise is guaranteed to settle within `ms` regardless of
 *  what the underlying fetch call ends up doing (which keeps running
 *  unawaited in the background -- harmless, since it has no UI still
 *  listening for it). */
function raceTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

// carries the parsed JSON error body (2026-08-19) -- routes across this app
// return typed codes on failure (e.g. {error: "pay"} vs {error: "verify"},
// see app/src/app/api/debates/[id]/second/route.ts and siblings), and until
// now every one of those codes was silently dropped: both get() and post()
// only threw a generic Error built from the HTTP status, so a caller had no
// way to tell "you need to verify" apart from "you need to pay" apart from
// "the server errored" -- they all just landed in the same bare
// catch (e) { console.error(...) } with nothing shown to the user. body is
// best-effort (undefined if the response wasn't JSON, e.g. a plain-text
// admin-route "forbidden") so a caller can safely do
// `e instanceof ApiError && (e.body as { error?: string })?.error === 'pay'`.
export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(method: string, path: string, status: number, body: unknown) {
    super(`${method} ${path} failed: ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function parseBodyBestEffort(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

/* Audit 2026-11-28 (mobile M1). Two changes shared by get() and post():
   - credentials: "omit". The comment above said a native client "has no
     cookie jar". It does (expo/fetch defaults to credentials: "include" and
     keeps cookies). A request sent before the session existed came back
     with a Set-Cookie for a DIFFERENT identity, the server then preferred
     that cookie over our header, and one person was split across two
     identities. The app never sends or stores cookies now (and the server
     prefers the header).
   - a missing session is bootstrapped here, once, instead of relying on
     every screen to remember `if (!(await hasSession())) await ensureSession()`. */
async function readySession(): Promise<void> {
  await sessionReady;
  if (!currentSessionId) await ensureSession();
}

export const get = async <T = unknown>(path: string): Promise<T> => {
  await readySession();
  const { signal, clear } = withTimeout(15000);
  const request = (async () => {
    try {
      const res = await fetch(`${API_URL}${path}`, { method: "GET", headers: getHeaders(), signal, credentials: "omit" });
      if (!res.ok) throw new ApiError("GET", path, res.status, await parseBodyBestEffort(res));
      return (await res.json()) as T;
    } finally {
      clear();
    }
  })();
  return raceTimeout(request, 15000, `GET ${path}`);
};

export const post = async <T = unknown>(path: string, body?: unknown): Promise<T> => {
  await readySession();
  const { signal, clear } = withTimeout(15000);
  const request = (async () => {
    try {
      const res = await fetch(`${API_URL}${path}`, {
        method: "POST",
        headers: { ...getHeaders(), "Content-Type": "application/json" },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
        credentials: "omit",
      });
      if (!res.ok) throw new ApiError("POST", path, res.status, await parseBodyBestEffort(res));
      return (await res.json()) as T;
    } finally {
      clear();
    }
  })();
  return raceTimeout(request, 15000, `POST ${path}`);
};

// Audio/video debate arguments (2026-08-24) -- NOT built on fetch()/FormData
// the way get()/post() are. Real bug found live on-device (2026-08-24,
// screenshot from the owner): a plain `fetch(url, { body: formData })` with
// an RN-style {uri, name, type} file part throws "Unsupported FormDataPart
// implementation" on this project's exact setup. Root cause traced, not
// guessed: metro.config.js's `unstable_enablePackageExports = true` (added
// for @noble/curves/@noble/hashes's package.json "exports" maps, see that
// file's own comment) has a documented side effect on Expo SDK 53+ --
// it also redirects the global fetch/Request/Response/Headers to expo/fetch
// instead of React Native's classic polyfill, and expo/fetch's own FormData
// support is a known, currently-open gap (expo/expo#33134) that doesn't
// accept RN's traditional file-part shape at all. Turning off
// enablePackageExports isn't an option -- that would break the signing
// library's own module resolution, a real, already-shipped feature.
//
// Fixed by not going through fetch/FormData for this one call at all:
// expo-file-system's File.upload() does the multipart upload via its own
// native upload task, entirely independent of whichever global fetch
// implementation is currently active. UploadResult's `body` is a raw
// string (this endpoint's own responses are always JSON, parsed by the
// caller) and `status` isn't auto-checked against 2xx the way fetch's
// `res.ok` is -- both handled explicitly below.
export const uploadMedia = async <T = unknown>(
  path: string,
  fileUri: string,
  fields: Record<string, string>,
  opts: { fieldName: string; mimeType: string },
): Promise<T> => {
  await readySession();
  const file = new File(fileUri);
  const result = await file.upload(`${API_URL}${path}`, {
    uploadType: UploadType.MULTIPART,
    fieldName: opts.fieldName,
    mimeType: opts.mimeType,
    parameters: fields,
    headers: getHeaders(),
    // Same 300s reasoning as before this rewrite: not just the server's own
    // 120s ffmpeg wall-clock cap (§9.1) -- that only covers the TRANSCODE
    // step, which starts AFTER the full upload already lands server-side.
    // A tighter timeout budgeted only for the transcode would abort
    // mid-upload on anything but a fast connection (250MB in under a
    // minute needs a sustained ~35+ Mbps upload, not guaranteed on
    // cellular).
    signal: AbortSignal.timeout(300000),
  });
  let body: unknown;
  try {
    body = JSON.parse(result.body);
  } catch {
    body = undefined;
  }
  if (result.status < 200 || result.status >= 300) throw new ApiError("POST", path, result.status, body);
  return body as T;
};

/** Convenience for the common "route to the right screen" branch every
 *  payment-gated action needs -- see debates/[id].tsx, (tabs)/debates.tsx,
 *  debates/new.tsx, and DebateComposer.tsx. */
export function errorCode(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null;
  const body = e.body as { error?: unknown } | undefined;
  return typeof body?.error === "string" ? body.error : null;
}
