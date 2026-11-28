import { currentAdmin } from "@/lib/adminAuth";
import { isUuid } from "@/lib/validate";
import { adminCodingAction } from "@/lib/queries";
import { redirectTo } from "@/lib/redirect";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await currentAdmin();
  if (!admin?.screens.has("coding")) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("not found", { status: 404 });
  const form = await request.formData();
  const action = String(form.get("action") ?? "");
  if (!["confirm", "reject", "up", "down"].includes(action)) {
    return new Response("unknown action", { status: 400 });
  }
  await adminCodingAction(id, action as "confirm" | "reject" | "up" | "down", admin.username);
  return redirectTo("/admin/coding", request);
}
