import Link from "next/link";
import { notFound } from "next/navigation";
import { hasAdminAccess } from "@/lib/adminAuth";
import { AdminAccessDenied } from "@/components/AdminAccessDenied";
import { adminFlagDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DisputeDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  if (!(await hasAdminAccess("disputes"))) return <AdminAccessDenied screen="disputes" />;
  const { id } = await params;
  const sp = await searchParams;
  const flag = await adminFlagDetail(id);
  if (!flag) notFound();

  const act = `/api/admin/flags/${id}`;
  // Typed events, not note text (audit H1) -- the same fields the server gate reads.
  const hasReply = flag.events.some((e: { event_type: string | null }) => e.event_type === "reply_received");
  const replySentEvent = flag.events.find((e: { event_type: string | null; recorded_at: string }) =>
    e.event_type === "reply_requested",
  );
  const hasEvidence = flag.citation_count > 0;
  const ERRORS: Record<string, string> = {
    reply_window_open: "Can't uphold yet — no right-of-reply request is on record, or the candidate hasn't replied and 14 days haven't passed since it was sent.",
    no_evidence: "Can't uphold — attach at least one evidence citation first. Nothing is published without a source.",
    second_admin_required: "Can't uphold — you sent the right-of-reply request, so a different disputes admin must review and uphold.",
    not_open: "This flag is no longer open.",
    bad_url: "The evidence link must be a full https:// address.",
    missing: "Evidence needs a title and a publisher.",
    no_reply_request: "Record the right-of-reply request before recording a reply.",
    already_requested: "A right-of-reply request is already on record.",
    empty: "That field can't be empty.",
  };
  const replySent = !!replySentEvent;
  // Found live 2026-08-29: this used to unlock Uphold/Dismiss the instant
  // replySent went true (the request was merely SENT), not after the 14
  // days that request itself promises the campaign actually elapsed, or a
  // reply came in. adminResolveFlag() now enforces the real gate server-
  // side regardless of what this page shows -- this just keeps the button
  // itself from appearing misleadingly early.
  const replyWindowElapsed =
    !!replySentEvent && Date.now() - new Date(replySentEvent.recorded_at).getTime() >= 14 * 86_400_000;
  const canResolve = hasEvidence && replySent && (hasReply || replyWindowElapsed);

  return (
    <>
      <p><Link href="/admin/disputes">← All disputes</Link></p>
      <div className="card">
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "baseline", flexWrap: "wrap" }}>
          <strong style={{ flex: 1 }}>{flag.full_name}</strong>
          {flag.published ? (
            <span className="pill broken">✗ upheld · published</span>
          ) : (
            <span className={`pill ${flag.status === "open" ? "pending" : "neutral"}`}>{flag.status}</span>
          )}
        </div>
        <p style={{ fontSize: "0.92rem" }}>{flag.description}</p>

        {flag.events.map(
          (e: { status: string; note: string | null; date: string; publisher: string | null; title: string | null; actor: string | null }, i: number) => (
            <div key={i} className="histline">
              <span className="hd">{e.date}</span>
              <span className="hl">{e.status}</span>
              <span style={{ flex: 1, minWidth: "14ch" }}>{e.note}{e.actor ? ` — ${e.actor}` : ""}</span>
              {e.publisher && <span className="chip cite">▣ {e.publisher} · {e.title}</span>}
            </div>
          ),
        )}

        {sp.error && <p className="nopos" role="alert">{ERRORS[sp.error] ?? "The action failed."}</p>}

        {flag.status === "open" && (
          <>
            <div className="grouph">Attach evidence (creates a citation + event)</div>
            <form className="admform" method="post" action={act}>
              <input type="hidden" name="action" value="evidence" />
              <input type="url" name="url" placeholder="Source URL (https://)" aria-label="Source URL" pattern="https://.+" required />
              <input type="text" name="title" placeholder="Title" aria-label="Title" required />
              <input type="text" name="publisher" placeholder="Publisher" aria-label="Publisher" required />
              <input type="date" name="published_at" aria-label="Date the source was published (leave empty if unknown)" />
              <button type="submit">Attach</button>
            </form>

            {!replySent ? (
              <form className="admform" method="post" action={act}>
                <input type="hidden" name="action" value="reply_request" />
                <input type="text" name="note" placeholder="How and when the request was delivered (e.g. email to campaign@…, 2026-12-01)" aria-label="How the request was delivered" required />
                <button type="submit">Record right-of-reply request (14-day window)</button>
              </form>
            ) : (
              <form className="admform" method="post" action={act}>
                <input type="hidden" name="action" value="reply" />
                <input type="text" name="note" placeholder="Paste the candidate's reply verbatim" aria-label="Reply" required />
                <button type="submit">Record reply</button>
              </form>
            )}

            <div className="grouph">Resolve</div>
            {/* Dismiss carries no publication risk (nothing damaging goes public), so it's
                never gated on the reply window -- only Uphold, which does, is. */}
            <div className="admform">
              <form method="post" action={act} style={{ flex: 1, display: "flex" }}>
                <input type="hidden" name="action" value="dismiss" />
                <button type="submit" style={{ width: "100%" }}>Dismiss</button>
              </form>
              {canResolve && (
                <form method="post" action={act} style={{ flex: 1, display: "flex" }}>
                  <input type="hidden" name="action" value="uphold" />
                  <button type="submit" style={{ width: "100%" }}>Uphold &amp; publish</button>
                </form>
              )}
            </div>
            {!canResolve && (
              <button className="gatebtn" disabled>
                Uphold &amp; publish — blocked
                <small>Needs at least one evidence citation, a recorded right-of-reply request, and then either the candidate&apos;s reply or 14 days. If another disputes admin exists, a different admin than the one who sent the request must uphold.</small>
              </button>
            )}
            <button className="gatebtn" disabled>
              Publish flag — blocked
              <small>CHECK (NOT published OR status = &apos;upheld&apos;) plus an evidence trigger — only an upheld, cited flag can go public</small>
            </button>
          </>
        )}
      </div>
    </>
  );
}
