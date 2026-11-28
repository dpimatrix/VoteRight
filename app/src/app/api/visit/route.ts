import { redirectTo } from "@/lib/redirect";
import { cookies } from "next/headers";
import { listBrowsableJurisdictions } from "@/lib/jurisdictions";
import { langFrom } from "@/lib/i18n";

/* Visitor mode: a read-only lens on another jurisdiction's ballot. Sets only a
   display cookie — residence, verification, and every participation right are
   untouched (eligibility always reads users.residence_jurisdiction_id). */
export async function POST(request: Request) {
  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  const target = String(form.get("jurisdiction") ?? "");
  const store = await cookies();
  if (!target) {
    store.delete("vr_visit");
  } else {
    const ok = (await listBrowsableJurisdictions()).some((j) => j.ocd_id === target);
    if (ok) {
      store.set("vr_visit", target, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 * 60 * 24, path: "/" });
    }
  }
  return redirectTo(`/?lang=${lang}`, request);
}
