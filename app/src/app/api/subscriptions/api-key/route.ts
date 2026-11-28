import { cookies } from "next/headers";
import { currentUserId } from "@/lib/anon";
import { langFrom } from "@/lib/i18n";
import { redirectTo } from "@/lib/redirect";
import { generateApiKey, hasTierAtLeast } from "@/lib/subscriptions";

export async function POST(request: Request) {
  const userId = await currentUserId();
  const form = await request.formData();
  const lang = langFrom(String(form.get("lang") ?? "en"));
  if (!userId || !(await hasTierAtLeast(userId, "champion"))) {
    return new Response("Champion tier required", { status: 403 });
  }
  const rawKey = await generateApiKey(userId);
  // Shown exactly once. Audit L2: the key used to ride in the redirect URL
  // (?newApiKey=...), which puts a live credential into proxy logs and
  // browser history. It now travels in a one-minute, httpOnly cookie scoped
  // to /subscribe -- the same pattern the admin enrollment secret uses.
  const store = await cookies();
  store.set("vr_new_api_key", rawKey, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/subscribe",
    maxAge: 60,
  });
  return redirectTo(`/subscribe?lang=${lang}`, request);
}
