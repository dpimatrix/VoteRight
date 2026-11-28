import { paymentVerifiedUserId, verifiedUserId } from "@/lib/anon";
import { postArgument, postMediaArgument } from "@/lib/debates";
import { requestContextOf } from "@/lib/requestContext";

export const runtime = "nodejs"; // fs + child_process (ffmpeg) below need the Node runtime, not edge

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: threadId } = await params;
  // Debate participation (2026-08-19) requires payment_verified specifically,
  // not just an address -- see anon.ts's paymentVerifiedUserId() doc comment.
  const userId = await paymentVerifiedUserId();
  if (!userId) return Response.json({ error: (await verifiedUserId()) ? "pay" : "verify" }, { status: 403 });

  // Audio/video arguments arrive as multipart/form-data (a file field); text
  // arguments keep the original JSON body below, unchanged.
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.startsWith("multipart/form-data")) {
    const form = await request.formData();
    const side = String(form.get("side") ?? "");
    const format = String(form.get("format") ?? "");
    const file = form.get("media");
    if (!["for", "against", "neutral_info"].includes(side)) {
      return Response.json({ error: "invalid" }, { status: 400 });
    }
    if (format !== "audio" && format !== "video") {
      return Response.json({ error: "invalid" }, { status: 400 });
    }
    if (!(file instanceof File) || file.size === 0) {
      return Response.json({ error: "invalid" }, { status: 400 });
    }
    const res = await postMediaArgument({
      threadId,
      userId,
      side: side as "for" | "against" | "neutral_info",
      format,
      file,
    });
    if (!res.ok) {
      const status =
        res.error === "processing_failed" ? 500 : res.error === "rate_limited" ? 429 : res.error === "closed" ? 409 : res.error === "not_eligible" ? 403 : 400;
      return Response.json({ error: res.error }, { status });
    }
    return Response.json({ prompted: false, id: res.id });
  }

  const b = (await request.json().catch(() => ({}))) as {
    side?: string; body?: string; citationUrl?: string; citationTitle?: string; claimResponse?: string;
    signature?: string; publicKeyFingerprint?: string;
  };
  if (!["for", "against", "neutral_info"].includes(b.side ?? "") || !b.body || b.body.length < 10) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  const res = await postArgument({
    threadId,
    userId,
    side: b.side as "for" | "against" | "neutral_info",
    body: b.body.slice(0, 4000),
    citationUrl: b.citationUrl || undefined,
    citationTitle: b.citationTitle || undefined,
    claimResponse: (["marked_as_opinion", "dismissed"].includes(b.claimResponse ?? "")
      ? b.claimResponse
      : undefined) as "marked_as_opinion" | "dismissed" | undefined,
    signature: b.signature || undefined,
    publicKeyFingerprint: b.publicKeyFingerprint || undefined,
    contextHash: (requestContextOf(request).contextHash ?? undefined),
  });
  // Typed failures are real HTTP errors now (audit M12 / mobile H2): a 200
  // with an error buried in the body was being read by clients as success.
  if ("error" in res && res.error) {
    const status = res.error === "rate_limited" ? 429 : res.error === "closed" ? 409 : res.error === "not_eligible" ? 403 : 400;
    return Response.json({ error: res.error }, { status });
  }
  if ("signatureInvalid" in res && res.signatureInvalid) {
    return Response.json({ error: "signature_invalid", prompted: false, signatureInvalid: true }, { status: 422 });
  }
  return Response.json(res);
}
