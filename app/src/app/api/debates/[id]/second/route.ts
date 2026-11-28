import { redirectTo } from "@/lib/redirect";
import { paymentVerifiedUserId, verifiedUserId } from "@/lib/anon";
import { secondProposal, userTier } from "@/lib/debates";
import { requestContextOf } from "@/lib/requestContext";
import { allowRequest, HOUR, tooMany } from "@/lib/rateLimit";
import { isUuid } from "@/lib/validate";
import { langFrom } from "@/lib/i18n";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await allowRequest("second", { perIp: 60, windowMs: HOUR }))) return tooMany();
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");
  // Debate participation (2026-08-19) requires payment_verified specifically,
  // not just an address -- see anon.ts's paymentVerifiedUserId() doc comment.
  const userId = await paymentVerifiedUserId();
  // Always computed, independent of whether this request also happens to be
  // signed (signing is best-effort/optional -- see secondProposal) -- Sybil
  // detection (ARCHITECTURE.md §9) needs to run on every second regardless.
  const requestContext = requestContextOf(request);

  if (isJson) {
    if (!userId) return Response.json({ error: (await verifiedUserId()) ? "pay" : "verify" }, { status: 403 });
    const b = (await request.json().catch(() => ({}))) as { signature?: string; publicKeyFingerprint?: string };
    const res = await secondProposal(
      id,
      userId,
      await userTier(userId),
      b.signature && b.publicKeyFingerprint
        ? { signature: b.signature, publicKeyFingerprint: b.publicKeyFingerprint, contextHash: requestContext.contextHash ?? undefined }
        : undefined,
      requestContext,
    );
    // Refusals are real HTTP errors (mobile H2: a 200 body was read as success).
    if ("signatureInvalid" in res && res.signatureInvalid) return Response.json({ error: "signature_invalid", signatureInvalid: true }, { status: 422 });
    if ("selfSecond" in res && res.selfSecond) return Response.json({ error: "self_second", selfSecond: true }, { status: 409 });
    if ("notOpen" in res) return Response.json({ error: "closed" }, { status: 409 });
    if ("notEligible" in res) return Response.json({ error: "not_eligible" }, { status: 403 });
    return Response.json(res);
  }

  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  if (!userId) return redirectTo((await verifiedUserId()) ? `/verify/payment?lang=${lang}` : `/verify?lang=${lang}`, request);
  const signature = form.get("signature") as string | null;
  const publicKeyFingerprint = form.get("publicKeyFingerprint") as string | null;
  const res = await secondProposal(
    id,
    userId,
    await userTier(userId),
    signature && publicKeyFingerprint
      ? { signature, publicKeyFingerprint, contextHash: requestContext.contextHash ?? undefined }
      : undefined,
    requestContext,
  );
  const err =
    "selfSecond" in res && res.selfSecond ? "&error=self"
    : "notEligible" in res ? "&error=jurisdiction"
    : "notOpen" in res || ("signatureInvalid" in res && res.signatureInvalid) ? "&error=1"
    : "";
  const dest = `/debates/${id}?lang=${lang}${err}`;
  return redirectTo(dest, request);
}
