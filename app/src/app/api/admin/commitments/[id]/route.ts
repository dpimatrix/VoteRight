import { redirectTo } from "@/lib/redirect";
import { hasAdminAccess } from "@/lib/adminAuth";
import { recordCommitment } from "@/lib/referenda";
import { isUuid } from "@/lib/validate";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasAdminAccess("mandates"))) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const form = await request.formData();
  const stance = String(form.get("stance") ?? "no_response") as "commit" | "decline" | "no_response";
  const res = await recordCommitment({
    commitmentId: id,
    stance,
    statement: String(form.get("statement") ?? "") || undefined,
    citationUrl: String(form.get("url") ?? "") || undefined,
    citationTitle: String(form.get("title") ?? "") || undefined,
  });
  const err = res === "needs_citation" ? "?e=cite" : res === "ok" ? "" : `?e=commit_${res}`;
  return redirectTo(`/admin/mandates${err}`, request);
}
