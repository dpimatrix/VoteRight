import { redirectTo } from "@/lib/redirect";
import { hasAdminAccess } from "@/lib/adminAuth";
import { scheduleReferendum } from "@/lib/referenda";

export async function POST(request: Request) {
  if (!(await hasAdminAccess("mandates"))) return new Response("forbidden", { status: 403 });
  const form = await request.formData();
  const res = await scheduleReferendum(
    String(form.get("proposal_id") ?? ""),
    String(form.get("question") ?? ""),
    String(form.get("opens_at") ?? ""),
    String(form.get("closes_at") ?? ""),
  );
  return redirectTo(res === "ok" ? "/admin/mandates" : `/admin/mandates?e=schedule_${res}`, request);
}
