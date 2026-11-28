import { currentUserId } from "@/lib/anon";
import { db } from "@/lib/db";
import { registerPushToken } from "@/lib/notifications";

/* Mobile-only in practice (there's no equivalent web push wired up), but
   not gated to a native-client header -- registering a token this app
   never issued is harmless (Expo's push API will just fail on a garbage
   token when something eventually tries to send to it).

   { token, remove: true } unregisters the caller's own token -- used when
   the app signs out or resets its identity (audit 2026-11-28: a token was
   never removed, so a device went on receiving the old identity's pushes). */
export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "verify" }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as { token?: string; remove?: boolean };
  const token = b.token?.trim();
  if (!token || token.length > 300) return Response.json({ error: "invalid" }, { status: 400 });
  if (b.remove) {
    await db().query(`DELETE FROM push_tokens WHERE user_id = $1 AND token = $2`, [userId, token]);
    return Response.json({ ok: true });
  }
  await registerPushToken(userId, token);
  return Response.json({ ok: true });
}
