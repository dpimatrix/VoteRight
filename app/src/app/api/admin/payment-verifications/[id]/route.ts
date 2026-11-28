import { currentAdmin } from "@/lib/adminAuth";
import { redirectTo } from "@/lib/redirect";
import { reconcileCheckPayment, releaseHeldPayment } from "@/lib/paymentVerification";
import { isUuid } from "@/lib/validate";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await currentAdmin();
  if (!admin?.screens.has("payments")) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("not found", { status: 404 });
  const form = await request.formData().catch(() => null);
  if (form && String(form.get("action") ?? "") === "release") await releaseHeldPayment(id, admin.username);
  else await reconcileCheckPayment(id, admin.username);
  return redirectTo("/admin/payments", request);
}
