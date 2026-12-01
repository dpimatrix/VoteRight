import Link from "next/link";
import { PoliticianCampaignFields } from "@/components/PoliticianCampaignFields";
import { ReformTitleField } from "@/components/ReformTitleField";
import { CommunityTabs } from "@/components/CommunityTabs";
import { SiteHeader } from "@/components/SiteHeader";
import { creatableTargets, listCampaigns } from "@/lib/accountability";
import { currentUserId } from "@/lib/anon";
import { userTier } from "@/lib/debates";
import { langFrom, t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function AccountabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; error?: string }>;
}) {
  const sp = await searchParams;
  const lang = langFrom(sp.lang);
  const d = t(lang);
  const userId = await currentUserId();
  const tier = userId ? await userTier(userId) : "unverified";
  const verified = tier !== "unverified";
  const campaigns = await listCampaigns(userId);
  const { pathways, politicians } = await creatableTargets(userId);
  const petitionPathway = pathways.find(
    (p: { mechanism_type: string }) => p.mechanism_type === "charter_amendment_petition",
  );
  const officePathways = pathways.filter(
    (p: { mechanism_type: string }) => p.mechanism_type !== "charter_amendment_petition",
  );
  // See acct_no_coverage's own i18n comment: both lists empty means no
  // curated accountability_pathways data exists anywhere in this resident's
  // jurisdiction stack, not that no campaign is possible.
  const hasCoverage = officePathways.length > 0 || !!petitionPathway;

  return (
    <>
      <SiteHeader lang={lang} path="/accountability" />
      <div className="pagepad">
        <CommunityTabs lang={lang} d={d} active="accountability" />
        <div className="pagetitle">{d.acct_h}</div>
        <p className="sub">{d.acct_sub}</p>
        <div className="disclosure">
          <span className="tag">{lang === "es" ? "Consultivo" : "Advisory"}</span>
          <span>{d.acct_not_signature}</span>
        </div>

        {sp.error && <p className="nopos" role="alert">{d.acct_create_error}</p>}

        <div className="grouph">{d.acct_campaigns_h}</div>
        {campaigns.length === 0 && <p className="nopos">{d.acct_campaigns_none}</p>}
        {campaigns.map((c) => (
          <Link className="seat" key={c.id} href={`/accountability/${c.id}?lang=${lang}`}>
            <span className="seat-ic">{c.target_type === "politician" ? "◎" : "§"}</span>
            <span className="sname">
              {c.target_type === "politician" ? c.politician_name : c.reform_title}
              <span className="smeta">
                {d.mech[c.mechanism_type as keyof typeof d.mech] ?? c.mechanism_type} · {c.support_count} {d.acct_supporters}
                {c.moderation_status === "pending" ? ` · ${d.acct_pending_review}` : ""}
              </span>
            </span>
            <span className={`chip band ${c.is_binding ? "b2" : "b0"}`}>
              {c.is_binding ? d.acct_binding : d.acct_organizing}
            </span>
          </Link>
        ))}

        {verified ? (
          <>
            <div className="grouph">{d.acct_start_h}</div>
            {hasCoverage ? (
              <>
                <p className="nopos">{d.acct_review_note}</p>
                <div className="card">
                  <div className="pagetitle" style={{ marginTop: 0, fontSize: "1.02rem" }}>{d.acct_target_pol}</div>
                  <form method="post" action="/api/accountability" style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="target_type" value="politician" />
                    <PoliticianCampaignFields
                      officePathways={officePathways}
                      politicians={politicians}
                      mechLabel={d.mech as Record<string, string>}
                      lang={lang}
                      d={d}
                    />
                    <textarea name="description" rows={3} placeholder={d.acct_desc_ph} required minLength={20} maxLength={1500} />
                    <input
                      type="url"
                      name="citation_url"
                      className="statement"
                      style={{ minHeight: 0 }}
                      placeholder={d.acct_cite_required_ph}
                      pattern="https://.+"
                      required
                    />
                    <button className="btn" type="submit">{d.acct_submit_politician}</button>
                  </form>
                </div>
                {petitionPathway && (
                  <div className="card">
                    <div className="pagetitle" style={{ marginTop: 0, fontSize: "1.02rem" }}>{d.acct_target_reform}</div>
                    <form method="post" action="/api/accountability" style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="target_type" value="charter_or_law_change" />
                      <input type="hidden" name="pathway_id" value={(petitionPathway as { id: string }).id} />
                      <ReformTitleField
                        pathwayId={(petitionPathway as { id: string }).id}
                        placeholder={d.acct_reform_ph}
                        lang={lang}
                        d={d}
                      />
                      <textarea name="description" rows={3} placeholder={d.acct_desc_ph} required minLength={20} maxLength={1500} />
                      <input
                        type="url"
                        name="citation_url"
                        className="statement"
                        style={{ minHeight: 0 }}
                        placeholder={d.acct_cite_ph}
                      />
                      <button className="btn" type="submit">{d.acct_submit_reform}</button>
                    </form>
                  </div>
                )}
                <div className="privnote">
                  <span className="dot" style={{ background: "var(--adv)" }} />
                  <span>{d.acct_support_pub}</span>
                </div>
              </>
            ) : (
              <p className="nopos">{d.acct_no_coverage}</p>
            )}
          </>
        ) : (
          <Link className="btn secondary" href={`/verify?lang=${lang}`}>{d.verify_need}</Link>
        )}
      </div>
    </>
  );
}
