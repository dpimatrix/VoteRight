import { randomUUID } from "node:crypto";
import { resolveSession, revokeCurrentSession } from "@/lib/anon";
import { allowRequest, HOUR, tooMany } from "@/lib/rateLimit";

/* Bootstrap endpoint for the native app's anonymous identity. Idempotent: a
   client that already has a valid session id just gets it re-confirmed; a
   fresh client -- or one whose id was revoked, expired or malformed -- gets a
   newly minted one back in the response body to persist locally.

   Audit 2026-11-28: any string sent in the header used to become an
   identity, with no limit on how many could be minted. Only server-minted
   UUIDs are accepted now, and minting is rate limited per network. */
export async function POST(request: Request) {
  const existing = request.headers.get("x-voteright-session");
  if (existing && (await resolveSession(existing, false))) return Response.json({ sessionId: existing });
  if (!(await allowRequest("mint-session", { perIp: 30, windowMs: HOUR }))) return tooMany();
  const sessionId = randomUUID();
  await resolveSession(sessionId, true);
  return Response.json({ sessionId, replaced: Boolean(existing) });
}

/** "Sign out of this device" / "reset identity" (audit, mobile H1): the
    presented session stops working on the server. ?everywhere=1 revokes
    every session of the same person. */
export async function DELETE(request: Request) {
  const everywhere = new URL(request.url).searchParams.get("everywhere") === "1";
  const revoked = await revokeCurrentSession(everywhere);
  return Response.json({ revoked });
}
