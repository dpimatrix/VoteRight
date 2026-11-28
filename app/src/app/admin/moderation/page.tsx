import { hasAdminAccess } from "@/lib/adminAuth";
import { AdminAccessDenied } from "@/components/AdminAccessDenied";
import { moderationQueue, proposalModerationQueue, reportedThreadsQueue } from "@/lib/debates";

export const dynamic = "force-dynamic";

export default async function ModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ forceCloseFailed?: string }>;
}) {
  if (!(await hasAdminAccess("moderation"))) return <AdminAccessDenied screen="moderation" />;
  const sp = await searchParams;
  const [queue, reported, proposals] = await Promise.all([moderationQueue(), reportedThreadsQueue(), proposalModerationQueue()]);
  return (
    <>
      <div className="pagetitle">Proposal review</div>
      <p className="sub">
        A new proposal is visible only to its author until it is approved here. Read the title and
        body for claims about named people before approving. Removing a proposal hides it everywhere
        and closes its debate thread, if one is open, without sending it to a referendum.
      </p>
      {proposals.length === 0 && <p className="nopos">No proposals to review.</p>}
      {proposals.map((p) => (
        <div className="card" key={p.id}>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "baseline", flexWrap: "wrap" }}>
            <strong style={{ flex: 1 }}>{p.title}</strong>
            <span className={`chip band ${p.moderation_status === "pending" ? "b0" : "b2"}`}>
              {p.moderation_status === "pending" ? "Pending review" : `Public · ${p.status}`}
            </span>
            <span className="cover">{p.date}</span>
          </div>
          <div className="cover" style={{ margin: "0.2rem 0" }}>{p.display_name} · {p.topic} · {p.jurisdiction}</div>
          <p style={{ fontSize: "0.92rem", whiteSpace: "pre-wrap" }}>{p.body}</p>
          <div className="admform">
            {p.moderation_status === "pending" && (
              <form method="post" action={`/api/admin/moderation/${p.id}`} style={{ flex: 1, display: "flex" }}>
                <input type="hidden" name="kind" value="proposal" />
                <input type="hidden" name="action" value="approved" />
                <button type="submit" style={{ width: "100%" }}>Approve</button>
              </form>
            )}
            <form method="post" action={`/api/admin/moderation/${p.id}`} style={{ flex: 1, display: "flex" }}>
              <input type="hidden" name="kind" value="proposal" />
              <input type="hidden" name="action" value="removed" />
              <button type="submit" style={{ width: "100%" }}>Remove</button>
            </form>
          </div>
        </div>
      ))}

      <div style={{ marginTop: "1.5rem" }} />
      <div className="pagetitle">Reported debate threads</div>
      {sp.forceCloseFailed === "1" && (
        <p className="nopos">
          That thread was already closed by the time this request was processed (a participant vote succeeded, or
          another admin force-closed it first) — the reason you entered was not recorded anywhere. No action needed;
          it&apos;s already off this queue.
        </p>
      )}
      <p className="sub">
        Member reports of thread-level abuse (2026-08-24) — your own judgment
        call, below, for cases (spam, harassment) that aren&apos;t about debate
        being &quot;settled&quot; at all. This is separate from, not a replacement
        for, participant-vote &quot;call the question&quot;: that mechanism is back
        (2026-08-24) with two real floors — a minimum number of active
        participants and a minimum time open — so a thread can also close early
        on its own participants&apos; supermajority without any report or action
        from you here.
      </p>
      {reported.length === 0 && <p className="nopos">No open thread has an outstanding report.</p>}
      {reported.map((r) => (
        <div className="card" key={r.thread_id}>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "baseline", flexWrap: "wrap" }}>
            <strong style={{ flex: 1 }}>{r.proposal}</strong>
            <span className="chip band bm1">{r.report_count} report{r.report_count === 1 ? "" : "s"}</span>
          </div>
          <div className="cover" style={{ margin: "0.2rem 0" }}>
            Open {r.opened} · closes {r.closes} ·{" "}
            <a href={`/debates/${r.proposal_id}`} target="_blank" rel="noreferrer">view thread ↗</a>
          </div>
          {r.reasons.map((reason, i) => (
            <p key={i} className="nopos" style={{ margin: "0.2rem 0" }}>“{reason}”</p>
          ))}
          <form method="post" action={`/api/admin/debates/${r.thread_id}/force-close`} className="admform" style={{ marginTop: "0.5rem" }}>
            <input
              type="text"
              name="reason"
              placeholder="Reason for closing this thread early (required, shown in the audit trail)"
              required
              style={{ flex: 1 }}
            />
            <button type="submit" style={{ flexShrink: 0 }}>Force-close thread</button>
          </form>
        </div>
      ))}

      <div className="pagetitle" style={{ marginTop: "1.5rem" }}>Argument moderation queue</div>
      <p className="sub">
        Pre-publish review (§9): toxicity/spam screen stands in as human review at pilot
        scale. Claim-flag responses ride along so reviewers see how the author answered
        the citation prompt. Clustering-based lightweight review arrives with volume (§7.5).
      </p>
      {queue.length === 0 && <p className="nopos">Queue is empty.</p>}
      {queue.map((q) => (
        <div className="card" key={q.id}>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "baseline", flexWrap: "wrap" }}>
            <strong style={{ flex: 1 }}>{q.display_name}</strong>
            <span className={`chip band ${q.side === "for" ? "b1" : q.side === "against" ? "bm1" : "b0"}`}>{q.side}</span>
            <span className="cover">{q.date}</span>
          </div>
          <div className="cover" style={{ margin: "0.2rem 0" }}>{q.proposal}</div>
          {q.format === "text" && <p style={{ fontSize: "0.92rem" }}>{q.body_text}</p>}
          {q.format === "video" && q.video_url && (
            <video controls preload="metadata" src={q.video_url} style={{ width: "100%", maxWidth: 480, borderRadius: 8 }} />
          )}
          {q.format === "audio" && q.audio_url && (
            <audio controls preload="metadata" src={q.audio_url} style={{ width: "100%" }} />
          )}
          {q.citation_urls.length > 0 && (
            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", margin: "0.3rem 0" }}>
              {q.citation_urls.map((u) =>
                /^https:\/\//.test(u) ? (
                  <a key={u} className="chip userlink" href={u} target="_blank" rel="noreferrer noopener">↗ {u}</a>
                ) : (
                  <span key={u} className="chip userlink">↗ {u}</span>
                ),
              )}
            </div>
          )}
          {q.claim_text && (
            <p className="nopos" style={{ margin: "0.3rem 0" }}>
              Claim prompt: “{q.claim_text}” — author response: <strong>{q.claim_response}</strong>
            </p>
          )}
          <div className="admform">
            <form method="post" action={`/api/admin/moderation/${q.id}`} style={{ flex: 1, display: "flex" }}>
              <input type="hidden" name="action" value="approved" />
              <button type="submit" style={{ width: "100%" }}>Approve</button>
            </form>
            <form method="post" action={`/api/admin/moderation/${q.id}`} style={{ flex: 1, display: "flex" }}>
              <input type="hidden" name="action" value="removed" />
              <button type="submit" style={{ width: "100%" }}>Remove</button>
            </form>
          </div>
        </div>
      ))}
    </>
  );
}
