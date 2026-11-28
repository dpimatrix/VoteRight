import { currentAdmin, hasAdminAccess } from "@/lib/adminAuth";
import { forceCloseThread } from "@/lib/debates";
import { redirectTo } from "@/lib/redirect";
import { isUuid } from "@/lib/validate";

/* Admin force-close (2026-08-24, migration 093) -- the human-moderator
   replacement for the removed vote-based "call the question". Lives under
   the existing "moderation" screen rather than a new screen key: this is
   the same kind of judgment call as approving/removing an individual
   argument, just scoped to a whole thread. :id is the thread id (not the
   proposal id -- forceCloseThread() operates on forum_threads directly). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasAdminAccess("moderation"))) return new Response("forbidden", { status: 403 });
  const { id: threadId } = await params;
  if (!isUuid(threadId)) return Response.json({ error: "not_found" }, { status: 404 });
  const admin = await currentAdmin();
  // Same re-check every sibling admin route makes (priority-axes et al.):
  // hasAdminAccess() above and this second, independent currentAdmin() call
  // can race against the account being disabled/session revoked in between
  // -- fail with the same graceful 403 those routes give, not a raw 500
  // from a non-null assertion on a now-null admin.
  if (!admin) return new Response("forbidden", { status: 403 });
  const form = await request.formData();
  const reason = String(form.get("reason") ?? "").trim();
  // No error UI on this simple redirect-back form to surface a rejection to
  // -- same posture as the argument-moderation route right next to this one
  // -- but an unexplained early close has no audit trail, so this one case
  // is worth a hard stop rather than a silent no-op.
  if (!reason) return new Response("reason required", { status: 400 });
  const result = await forceCloseThread(threadId, admin.username, reason);
  // Found live 2026-08-29: forceCloseThread()'s {ok: false} (thread already
  // closed by the time this submitted -- CTQ succeeded, or another admin's
  // own force-close, in the gap between page load and this POST) was
  // silently discarded here. The admin got redirected back to the same
  // queue as if their action had taken effect either way, with zero
  // indication the reason they typed was never actually recorded anywhere.
  return redirectTo(`/admin/moderation${result.ok ? "" : "?forceCloseFailed=1"}`, request);
}
