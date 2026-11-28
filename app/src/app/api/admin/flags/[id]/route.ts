import { currentAdmin } from "@/lib/adminAuth";
import { isUuid } from "@/lib/validate";
import { redirectTo } from "@/lib/redirect";
import {
  adminAttachEvidence,
  adminFlagEvent,
  adminResolveFlag,
} from "@/lib/queries";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await currentAdmin();
  if (!admin?.screens.has("disputes")) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("not found", { status: 404 });
  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  const fail = (reason: string) => redirectTo(`/admin/disputes/${id}?error=${reason}`, request);

  if (action === "evidence") {
    const r = await adminAttachEvidence(
      id,
      String(form.get("url") ?? ""),
      String(form.get("title") ?? ""),
      String(form.get("publisher") ?? ""),
      admin.username,
      String(form.get("published_at") ?? "") || null,
    );
    if (!r.ok) return fail(r.reason);
  } else if (action === "reply_request") {
    // The note records HOW the request was really delivered (email, letter,
    // date) -- this console sends nothing by itself.
    const how = String(form.get("note") ?? "").trim();
    if (!how) return fail("empty");
    const r = await adminFlagEvent(id, "reply_requested", `Right of reply sent to the campaign — 14-day window opens. Delivered: ${how}`, admin.username);
    if (!r.ok) return fail(r.reason);
  } else if (action === "reply") {
    const text = String(form.get("note") ?? "").trim();
    if (!text) return fail("empty");
    const r = await adminFlagEvent(id, "reply_received", `REPLY (right of reply): ${text}`, admin.username);
    if (!r.ok) return fail(r.reason);
  } else if (action === "uphold") {
    const result = await adminResolveFlag(id, "upheld", "Resolved: UPHELD — published with evidence and any reply attached.", admin);
    if (!result.ok) return fail(result.reason);
  } else if (action === "dismiss") {
    const result = await adminResolveFlag(id, "dismissed", "Resolved: DISMISSED — evidence and reply retained in the append-only record.", admin);
    if (!result.ok) return fail(result.reason);
  } else {
    return new Response("unknown action", { status: 400 });
  }
  return redirectTo(`/admin/disputes/${id}`, request);
}
