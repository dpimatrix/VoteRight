import { redirectTo } from "@/lib/redirect";
import { hasAdminAccess } from "@/lib/adminAuth";
import { recordRaceOutcome } from "@/lib/referenda";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasAdminAccess("mandates"))) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  const form = await request.formData();
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID.test(id)) return new Response("not found", { status: 404 });
  const won = form.getAll("won").map(String).filter((v) => UUID.test(v));
  await recordRaceOutcome(id, won);
  return redirectTo("/admin/mandates", request);
}
