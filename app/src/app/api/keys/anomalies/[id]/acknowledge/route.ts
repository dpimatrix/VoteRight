import { currentOrNewUserId } from "@/lib/anon";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/validate";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const userId = await currentOrNewUserId();
  const res = await db().query(
    `UPDATE user_key_events SET acknowledged_at = now()
      WHERE id = $1 AND user_id = $2 AND event = 'used_from_new_context'`,
    [id, userId],
  );
  return Response.json({ ok: (res.rowCount ?? 0) > 0 });
}
