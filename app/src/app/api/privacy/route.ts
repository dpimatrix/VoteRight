import { redirectTo } from "@/lib/redirect";
import { currentOrNewUserId, currentUserId } from "@/lib/anon";
import { langFrom } from "@/lib/i18n";
import { createRequest, myRequests, type RequestType } from "@/lib/privacy";
import { allowRequest, DAY, tooMany } from "@/lib/rateLimit";

const TYPES: RequestType[] = ["access", "correction", "deletion", "portability", "appeal"];

/** The caller's own requests and their status -- used by the native app's
    "My data" screen (audit, mobile H3). */
export async function GET() {
  const userId = await currentUserId();
  return Response.json({ requests: userId ? await myRequests(userId) : [] });
}

export async function POST(request: Request) {
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");

  // JSON branch (audit, mobile H3): the native app's privacy link used to
  // open the website in a separate browser sheet with its own cookie, so a
  // deletion request was filed against a brand-new, empty identity. The app
  // now posts here with its own session header and the request lands on the
  // identity that actually holds the data.
  if (isJson) {
    const userId = await currentUserId();
    if (!userId) return Response.json({ error: "no_session" }, { status: 401 });
    if (!(await allowRequest("privacy", { userId, perIp: 20, perUser: 5, windowMs: DAY }))) return tooMany();
    const b = (await request.json().catch(() => ({}))) as { type?: string; details?: string; contact?: string; appealOf?: string };
    if (!TYPES.includes(b.type as RequestType)) return Response.json({ error: "invalid" }, { status: 400 });
    const res = await createRequest({
      userId,
      type: b.type as RequestType,
      details: b.details ? String(b.details) : undefined,
      responseContact: b.contact ? String(b.contact) : undefined,
      appealOf: b.appealOf ? String(b.appealOf) : undefined,
    });
    return res.ok ? Response.json({ ok: true, id: res.id }) : Response.json({ error: "invalid" }, { status: 400 });
  }

  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  const type = String(form.get("type") ?? "");
  if (!TYPES.includes(type as RequestType)) {
    return redirectTo(`/privacy/request?lang=${lang}`, request);
  }
  // No verification gate: MODPA rights belong to everyone we hold data about,
  // including unverified visitors — the cookie identity IS the authentication,
  // because it is the same identity the data is stored under.
  const userId = await currentOrNewUserId();
  if (!(await allowRequest("privacy", { userId, perIp: 20, perUser: 5, windowMs: DAY }))) {
    return redirectTo(`/privacy/request?lang=${lang}&error=1`, request);
  }
  const res = await createRequest({
    userId,
    type: type as RequestType,
    details: String(form.get("details") ?? "") || undefined,
    responseContact: String(form.get("contact") ?? "") || undefined,
    appealOf: String(form.get("appeal_of") ?? "") || undefined,
  });
  // createRequest()'s own {ok:false} (an appeal with no request of the
  // caller's own to appeal, or too many open requests) must not be reported
  // as "Request received".
  return redirectTo(`/privacy/request?lang=${lang}&${res.ok ? "ok=1" : "error=1"}`, request);
}
