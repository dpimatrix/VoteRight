import { redirectTo } from "@/lib/redirect";
import { currentUserId, paymentVerifiedUserId, verifiedUserId } from "@/lib/anon";
import { allowRequest, DAY, tooMany } from "@/lib/rateLimit";
import { createProposal, listProposals } from "@/lib/debates";
import { langFrom } from "@/lib/i18n";
import { requestContextOf } from "@/lib/requestContext";

export async function GET() {
  return Response.json({ proposals: await listProposals(await currentUserId()) });
}

export async function POST(request: Request) {
  const isJson = (request.headers.get("content-type") ?? "").includes("application/json");
  // Debate participation (2026-08-19) requires payment_verified specifically,
  // not just an address -- see anon.ts's paymentVerifiedUserId() doc comment.
  const userId = await paymentVerifiedUserId();

  if (isJson) {
    if (!userId) return Response.json({ error: (await verifiedUserId()) ? "pay" : "verify" }, { status: 403 });
    if (!(await allowRequest("proposal", { userId, perIp: 10, perUser: 3, windowMs: DAY }))) return tooMany();
    const b = (await request.json().catch(() => ({}))) as {
      topicId?: string; title?: string; body?: string;
      signature?: string; publicKeyFingerprint?: string;
    };
    const res = await createProposal({
      userId,
      topicId: String(b.topicId ?? ""),
      title: String(b.title ?? "").slice(0, 200),
      body: String(b.body ?? "").slice(0, 4000),
      signature: b.signature || undefined,
      publicKeyFingerprint: b.publicKeyFingerprint || undefined,
      contextHash: (requestContextOf(request).contextHash ?? undefined),
    });
    if ("invalid" in res) return Response.json({ error: "invalid" }, { status: 400 });
    return Response.json(res);
  }

  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  if (!userId) return redirectTo((await verifiedUserId()) ? `/verify/payment?lang=${lang}` : `/verify?lang=${lang}`, request);
  if (!(await allowRequest("proposal", { userId, perIp: 10, perUser: 3, windowMs: DAY }))) {
    return redirectTo(`/debates?lang=${lang}&error=rate`, request);
  }
  const res = await createProposal({
    userId,
    topicId: String(form.get("topicId") ?? ""),
    title: String(form.get("title") ?? "").slice(0, 200),
    body: String(form.get("body") ?? "").slice(0, 4000),
    signature: (form.get("signature") as string) || undefined,
    publicKeyFingerprint: (form.get("publicKeyFingerprint") as string) || undefined,
    contextHash: (requestContextOf(request).contextHash ?? undefined),
  });
  if (res.signatureInvalid) return redirectTo(`/debates?lang=${lang}&error=signature`, request);
  if ("invalid" in res) return redirectTo(`/debates?lang=${lang}&error=invalid`, request);
  return redirectTo(`/debates/${res.id}?lang=${lang}`, request);
}
