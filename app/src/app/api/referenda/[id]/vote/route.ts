import { redirectTo } from "@/lib/redirect";
import { verifiedUserId } from "@/lib/anon";
import { castBallot } from "@/lib/referenda";
import { allowRequest, HOUR, tooMany } from "@/lib/rateLimit";
import { isUuid } from "@/lib/validate";
import { langFrom } from "@/lib/i18n";

/* §10.1: this handler is on the redemption code path — it must never log,
   trace, or persist the (user, choice) pair it necessarily sees in transit.
   That applies to both branches below: neither ever writes `choice` anywhere
   but the castBallot() call itself. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await allowRequest("vote", { perIp: 60, windowMs: HOUR }))) return tooMany();
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");
  const userId = await verifiedUserId();

  if (isJson) {
    if (!userId) return Response.json({ error: "verify" }, { status: 403 });
    const { choice } = (await request.json().catch(() => ({}))) as { choice?: string };
    const outcome = await castBallot(id, userId, String(choice ?? ""));
    return Response.json({ outcome });
  }

  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  const choice = String(form.get("choice") ?? "");
  if (!userId) return redirectTo(`/verify?lang=${lang}`, request);
  await castBallot(id, userId, choice);
  return redirectTo(`/referenda/${id}?lang=${lang}`, request);
}
