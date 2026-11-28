import { redirectTo } from "@/lib/redirect";
import { cookies } from "next/headers";
import { currentAdmin, revokeSessions, sessionCookieName } from "@/lib/adminAuth";

export async function POST(request: Request) {
  // Invalidate on the server too (audit L11): clearing the cookie alone left
  // the signed session usable for up to 12 hours by anyone who had copied it.
  const admin = await currentAdmin();
  if (admin) await revokeSessions(admin.id);
  const store = await cookies();
  store.delete(sessionCookieName());
  store.delete("vr_admin"); // legacy dev cookie
  return redirectTo("/admin", request);
}
