import { redirectTo } from "@/lib/redirect";
import { supportCampaign } from "@/lib/accountability";
import { verifiedUserId } from "@/lib/anon";
import { userTier } from "@/lib/debates";
import { langFrom } from "@/lib/i18n";
import { allowRequest, HOUR, tooMany } from "@/lib/rateLimit";
import { requestContextOf } from "@/lib/requestContext";
import { isUuid } from "@/lib/validate";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");
  if (!isUuid(id)) return isJson ? Response.json({ error: "not_found" }, { status: 404 }) : redirectTo("/accountability", request);
  const userId = await verifiedUserId();
  // Always computed, signed or not: campaign support had no abuse logging at
  // all before the 2026-11-28 audit (H3).
  const requestContext = requestContextOf(request);

  if (isJson) {
    if (!userId) return Response.json({ error: "verify" }, { status: 403 });
    if (!(await allowRequest("support", { userId, perIp: 60, perUser: 30, windowMs: HOUR }))) return tooMany();
    const b = (await request.json().catch(() => ({}))) as { signature?: string; publicKeyFingerprint?: string };
    const res = await supportCampaign(
      id,
      userId,
      await userTier(userId),
      b.signature && b.publicKeyFingerprint
        ? { signature: b.signature, publicKeyFingerprint: b.publicKeyFingerprint, contextHash: requestContext.contextHash ?? undefined }
        : undefined,
      requestContext,
    );
    // Refusals are real HTTP errors (audit, mobile H2): this used to answer
    // 200 with a bare string, which clients read as success.
    if (res === "signature_invalid") return Response.json({ error: "signature_invalid" }, { status: 422 });
    if (res === "not_eligible") return Response.json({ error: "not_eligible" }, { status: 403 });
    return Response.json({ ok: true, result: res });
  }

  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  if (!userId) return redirectTo(`/verify?lang=${lang}`, request);
  if (!(await allowRequest("support", { userId, perIp: 60, perUser: 30, windowMs: HOUR }))) {
    return redirectTo(`/accountability/${id}?lang=${lang}&e=nel`, request);
  }
  const signature = form.get("signature") as string | null;
  const publicKeyFingerprint = form.get("publicKeyFingerprint") as string | null;
  const res = await supportCampaign(
    id,
    userId,
    await userTier(userId),
    signature && publicKeyFingerprint
      ? { signature, publicKeyFingerprint, contextHash: requestContext.contextHash ?? undefined }
      : undefined,
    requestContext,
  );
  const err = res === "not_eligible" ? "&e=nel" : res === "signature_invalid" ? "&e=sig" : "";
  return redirectTo(`/accountability/${id}?lang=${lang}${err}`, request);
}
