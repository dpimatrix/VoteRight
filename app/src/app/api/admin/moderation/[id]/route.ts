import { currentAdmin } from "@/lib/adminAuth";
import { moderate, moderateProposal } from "@/lib/debates";
import { redirectTo } from "@/lib/redirect";
import { isUuid } from "@/lib/validate";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await currentAdmin();
  if (!admin?.screens.has("moderation")) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("not found", { status: 404 });
  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  if (!["approved", "removed"].includes(action)) return new Response("bad action", { status: 400 });
  // kind=proposal moderates the proposal itself (audit M4); default is an argument.
  if (String(form.get("kind") ?? "") === "proposal") {
    await moderateProposal(id, action as "approved" | "removed", admin.username);
  } else {
    await moderate(id, action as "approved" | "removed", admin.username);
  }
  return redirectTo("/admin/moderation", request);
}
