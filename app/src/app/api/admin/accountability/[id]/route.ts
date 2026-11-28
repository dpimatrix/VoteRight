import { redirectTo } from "@/lib/redirect";
import { adminModerateCampaign, adminUpdateCampaign } from "@/lib/accountability";
import { currentAdmin } from "@/lib/adminAuth";
import { isUuid } from "@/lib/validate";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await currentAdmin();
  if (!admin?.screens.has("accountability")) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("not found", { status: 404 });
  const form = await request.formData();

  // Review decision (approve / remove / back to pending) -- audit C1.
  const moderation = String(form.get("moderation") ?? "");
  if (moderation) {
    const res = await adminModerateCampaign(id, moderation, admin.username);
    return redirectTo(res === "ok" ? "/admin/accountability" : `/admin/accountability?error=${res}`, request);
  }

  await adminUpdateCampaign(
    id,
    String(form.get("status") ?? "") || undefined,
    String(form.get("external_petition_status") ?? "") || undefined,
  );
  return redirectTo("/admin/accountability", request);
}
