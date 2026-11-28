import { currentUserId } from "@/lib/anon";
import { referendumDetail } from "@/lib/referenda";
import { isUuid } from "@/lib/validate";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const userId = await currentUserId();
  const ref = await referendumDetail(id, userId);
  if (!ref) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(ref);
}
