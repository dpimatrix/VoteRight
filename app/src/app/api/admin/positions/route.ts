import { redirectTo } from "@/lib/redirect";
import { currentAdmin } from "@/lib/adminAuth";
import { createPositionFromVote } from "@/lib/positions";

export async function POST(request: Request) {
  const admin = await currentAdmin();
  if (!admin?.screens.has("positions")) return new Response("forbidden", { status: 403 });
  const form = await request.formData();
  const politicianId = String(form.get("politician_id") ?? "");
  const res = await createPositionFromVote({
    politicianId,
    billExternalId: String(form.get("bill_external_id") ?? ""),
    axisId: String(form.get("axis_id") ?? ""),
    value: Number(form.get("value")),
    statement: String(form.get("statement") ?? "").slice(0, 500),
    codedBy: admin.username,
  });
  const q = res === "ok" ? "ok=1" : `e=${res}`;
  return redirectTo(`/admin/positions?politician=${encodeURIComponent(politicianId)}&${q}`, request);
}
