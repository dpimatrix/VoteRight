import { redirectTo } from "@/lib/redirect";
import { verifiedUserId } from "@/lib/anon";
import { userTier } from "@/lib/debates";
import { issueBallot } from "@/lib/referenda";
import { requestContextOf } from "@/lib/requestContext";
import { allowRequest, HOUR, tooMany } from "@/lib/rateLimit";
import { isUuid } from "@/lib/validate";
import { langFrom } from "@/lib/i18n";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await allowRequest("ballot", { perIp: 60, windowMs: HOUR }))) return tooMany();
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");
  const userId = await verifiedUserId();
  const requestContext = requestContextOf(request);

  if (isJson) {
    if (!userId) return Response.json({ error: "verify" }, { status: 403 });
    const outcome = await issueBallot(id, userId, await userTier(userId), requestContext);
    return Response.json({ outcome });
  }

  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  if (!userId) return redirectTo(`/verify?lang=${lang}`, request);
  const res = await issueBallot(id, userId, await userTier(userId), requestContext);
  const err = res === "not_eligible" ? "&e=nel" : res === "too_recent" ? "&e=tr" : "";
  return redirectTo(`/referenda/${id}?lang=${lang}${err}`, request);
}
