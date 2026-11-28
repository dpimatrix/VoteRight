import { paymentVerifiedUserId, verifiedUserId } from "@/lib/anon";
import { ctqVote } from "@/lib/debates";
import { redirectTo } from "@/lib/redirect";
import { requestContextOf } from "@/lib/requestContext";
import { allowRequest, HOUR, tooMany } from "@/lib/rateLimit";
import { isUuid, safeBackPath } from "@/lib/validate";
import { langFrom } from "@/lib/i18n";

/* Restored 2026-08-24 (migration 094) after being removed in migration 093
   -- see debates.ts's ctqVote() header comment for why the underlying
   mechanism came back with floors rather than staying removed. :id is the
   thread id, matching second/report's own convention for thread-scoped
   actions under /api/debates/[id]/. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await allowRequest("ctq", { perIp: 60, windowMs: HOUR }))) return tooMany();
  const { id: threadId } = await params;
  if (!isUuid(threadId)) return Response.json({ error: "not_found" }, { status: 404 });
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");
  // Debate participation (2026-08-19) requires payment_verified specifically
  // -- see anon.ts's paymentVerifiedUserId() doc comment.
  const userId = await paymentVerifiedUserId();
  const requestContext = requestContextOf(request);

  if (isJson) {
    if (!userId) return Response.json({ error: (await verifiedUserId()) ? "pay" : "verify" }, { status: 403 });
    const res = await ctqVote(threadId, userId, requestContext);
    return Response.json(res);
  }

  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  const back = safeBackPath(String(form.get("back") ?? "/debates"), "/debates");
  if (!userId) return redirectTo((await verifiedUserId()) ? `/verify/payment?lang=${lang}` : `/verify?lang=${lang}`, request);
  // Found live 2026-08-29: this used to discard ctqVote()'s own {ok: false}
  // entirely -- reachable via the same class of race every other action on
  // this page has (floors/thread-open state changing in the gap between
  // page load and submit). ctqVote itself has no differentiated reason
  // (all three of its own rejection branches collapse to a bare
  // {ok: false}), so this surfaces the generic action-error banner rather
  // than a specific one -- still real feedback instead of none at all.
  const res = await ctqVote(threadId, userId, requestContext);
  if (!res.ok) return redirectTo(`${back}?lang=${lang}&error=ctq`, request);
  return redirectTo(`${back}?lang=${lang}`, request);
}
