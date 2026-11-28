import { adminCampaigns } from "@/lib/accountability";
import { hasAdminAccess } from "@/lib/adminAuth";
import { AdminAccessDenied } from "@/components/AdminAccessDenied";

export const dynamic = "force-dynamic";

const STATUSES = ["gathering_support", "threshold_met", "submitted_to_authority", "closed"];
const EXT = [
  "not_applicable", "not_started", "gathering_signatures",
  "submitted_to_board_of_elections", "certified", "on_ballot", "failed_certification",
];
const MOD_LABEL: Record<string, string> = { pending: "Pending review", approved: "Approved (public)", removed: "Removed" };
const ERRORS: Record<string, string> = {
  needs_citation: "A campaign that names a politician cannot be approved without a source link.",
  invalid: "That review action was not valid.",
};

export default async function AdminAccountabilityPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await hasAdminAccess("accountability"))) return <AdminAccessDenied screen="accountability" />;
  const { error } = await searchParams;
  const campaigns = await adminCampaigns();
  return (
    <>
      <div className="pagetitle">Accountability campaigns</div>
      <p className="sub">
        §7.4: in-app status (support pipeline) and external petition status (the real
        Board of Elections process) are tracked separately and must never be conflated.
        Disclosure text is generated at creation and is not editable here or anywhere.
      </p>
      <p className="sub">
        Review: a new campaign is visible only to its author until it is approved here.
        Read the text and open every source link first. A campaign that names a politician
        needs a source link before it can be approved. Removing hides it from everyone.
      </p>
      {error && <p className="nopos" role="alert">{ERRORS[error] ?? "The action failed."}</p>}
      {campaigns.length === 0 && <p className="nopos">No campaigns.</p>}
      {campaigns.map((c) => (
        <div className="card" key={c.id}>
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "baseline", flexWrap: "wrap" }}>
            <strong style={{ flex: 1, fontSize: "0.92rem" }}>
              {c.target_type === "politician" ? c.politician_name : c.reform_title}
            </strong>
            <span className={`chip band ${c.moderation_status === "approved" ? "b2" : c.moderation_status === "removed" ? "bm2" : "b0"}`}>
              {MOD_LABEL[c.moderation_status] ?? c.moderation_status}
            </span>
            <span className="chip band b0">{c.mechanism_type}</span>
            <span className="cover">{c.support_count} supporters</span>
          </div>
          <p style={{ fontSize: "0.9rem", margin: "0.35rem 0" }}>{c.description}</p>
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", margin: "0.35rem 0" }}>
            {c.citation_urls.length === 0 ? (
              <span className="nopos">No source link.</span>
            ) : (
              c.citation_urls.map((u) => (
                /^https:\/\//.test(u) ? (
                  <a key={u} className="chip cite" href={u} target="_blank" rel="noreferrer noopener">▣ {u}</a>
                ) : (
                  <span key={u} className="chip cite">▣ {u}</span>
                )
              ))
            )}
          </div>
          <form method="post" action={`/api/admin/accountability/${c.id}`} className="admform">
            {c.moderation_status !== "approved" && (
              <button type="submit" name="moderation" value="approved">Approve</button>
            )}
            {c.moderation_status !== "removed" && (
              <button type="submit" name="moderation" value="removed">Remove</button>
            )}
          </form>
          <form method="post" action={`/api/admin/accountability/${c.id}`} className="admform">
            <label style={{ flex: 1, fontSize: "0.8rem" }}>
              Status
              <select name="status" defaultValue={c.status} style={{ width: "100%" }}>
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            {c.mechanism_type === "charter_amendment_petition" && (
              <label style={{ flex: 1, fontSize: "0.8rem" }}>
                External petition
                <select name="external_petition_status" defaultValue={c.external_petition_status} style={{ width: "100%" }}>
                  {EXT.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            )}
            <button type="submit">Update</button>
          </form>
        </div>
      ))}
    </>
  );
}
