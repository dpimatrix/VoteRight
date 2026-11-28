import { redirectTo } from "@/lib/redirect";
import { currentAdmin, setOwnPassword } from "@/lib/adminAuth";
import { allow } from "@/lib/rateLimit";

/** Set or change the signed-in admin's own password (audit H2). Reachable by a
    session that has no password yet -- that is its only permitted action. */
export async function POST(request: Request) {
  const admin = await currentAdmin();
  if (!admin) return new Response("forbidden", { status: 403 });
  if (!allow(`admin-password:${admin.id}`, 10, 15 * 60_000)) return redirectTo("/admin?pw=wait", request);
  const form = await request.formData();
  const next = String(form.get("new_password") ?? "");
  if (next !== String(form.get("confirm_password") ?? "")) return redirectTo("/admin?pw=mismatch", request);
  const res = await setOwnPassword(admin.id, next, String(form.get("current_password") ?? ""));
  return redirectTo(res === "ok" ? "/admin?pw=ok" : `/admin?pw=${res}`, request);
}
