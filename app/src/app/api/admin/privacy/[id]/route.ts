import { redirectTo } from "@/lib/redirect";
import { currentAdmin } from "@/lib/adminAuth";
import { isUuid } from "@/lib/validate";
import { adminResolveRequest, executeDeletion } from "@/lib/privacy";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await currentAdmin();
  if (!admin?.screens.has("privacy")) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("not found", { status: 404 });
  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  const note = String(form.get("note") ?? "") || undefined;

  if (action === "in_progress" || action === "completed" || action === "denied") {
    const result = await adminResolveRequest(id, action, note);
    if (!result.ok) return redirectTo("/admin/privacy?deletionNotExecuted=1", request);
  } else if (action === "execute_deletion") {
    // The user to erase comes from the request row, never from the form (audit M8).
    const res = await executeDeletion(id, admin.username);
    if (!res.ok) return redirectTo(`/admin/privacy?deletionError=${res.reason}`, request);
  } else {
    return new Response("unknown action", { status: 400 });
  }
  return redirectTo("/admin/privacy", request);
}
