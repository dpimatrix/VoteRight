import { BallotSeats } from "@/components/BallotSeats";
import { SiteHeader } from "@/components/SiteHeader";
import { StepStrip } from "@/components/StepStrip";
import { currentUserId } from "@/lib/anon";
import { loadBallotView } from "@/lib/ballotView";
import { logPendingSeatViews } from "@/lib/coverage";
import { lastVerifiedAt } from "@/lib/debates";
import { langFrom, t } from "@/lib/i18n";
import { currentCycleYear, hasUnnarrowedDistrictSeats, nextElectionYear } from "@/lib/jurisdictions";
import { loadPriorities } from "@/lib/queries";

export const dynamic = "force-dynamic";

/* Home ("My ballot"). Layout since the 2026-12-01 navigation redesign:
   the three-step strip first, then the seats folded by level of government,
   then the notes and "browse another area". The seat rows themselves live in
   components/BallotSeats.tsx and the data loading in lib/ballotView.ts. */
export default async function BallotPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const lang = langFrom((await searchParams).lang);
  const d = t(lang);
  const userId = await currentUserId();
  const { residence, residenceId, browsable, visited, displayId, offices, jurisdictions } = await loadBallotView(userId);
  // Same lastVerifiedAt already used on /verify's own "currently verified"
  // line -- surfaced here too so the persistent Ballot-page label answers
  // "as of when" without making a resident click through to /verify to
  // find out (owner asked for this directly, 2026-08-23).
  const verifiedAt = userId && residence ? await lastVerifiedAt(userId) : null;
  // Three or more priorities is the same bar /matches uses before it shows results.
  const hasPriorities = userId ? (await loadPriorities(userId)).length >= 3 : false;

  // Race/candidate coverage tracking, prioritization signal (docs/BACKLOG.md,
  // 2026-08-23 entry) -- log which Pending seats this real, address-verified
  // resident's OWN ballot actually shows them, never a visitor's browsed
  // jurisdiction. Mirrors SeatRow's own tracked/judicial/offCycle branching
  // (components/BallotSeats.tsx) exactly (a seat only reaches the Pending
  // "later" chip under the same three conditions) -- if that branching ever
  // changes, this must change with it or the signal silently drifts from what
  // residents actually see. Fire-and-forget: never blocks the page on a
  // logging write. Seats inside a folded group still count: they are on the
  // resident's ballot whether or not the group is open.
  if (!visited && residenceId && userId) {
    const pendingOfficeIds = offices
      .filter((o) => {
        if (o.race_id !== null || o.level === "judicial") return false;
        const nextYear = nextElectionYear(o.term_start_year, o.term_length_years, o.term_start_precise ? (o.term_start_month ?? null) : null);
        const offCycle =
          o.level !== "municipal" &&
          o.term_length_years > 2 &&
          o.term_start_precise &&
          nextYear !== null &&
          nextYear !== currentCycleYear();
        return !offCycle;
      })
      .map((o) => o.id);
    void logPendingSeatViews(userId, pendingOfficeIds);
  }

  return (
    <>
      <SiteHeader lang={lang} path="/" />
      <div className="hero">
        <h1>{d.home_h}</h1>
        <p>{d.home_sub}</p>
      </div>
      <div className="pagepad wide home">
        <div className="home-steps">
          <StepStrip
            lang={lang}
            d={d}
            residenceName={residence ? residence.name : null}
            hasPriorities={hasPriorities}
            matchesHref={`/matches?lang=${lang}`}
          />
          {residence && verifiedAt && (
            <p className="nopos" style={{ margin: "0.3rem 0 0" }}>
              {d.step_address}: {d.verify_since} {verifiedAt.toLocaleDateString(lang === "es" ? "es" : "en-US")}
            </p>
          )}
        </div>
        <div className="home-seats">
          {visited && (
            <div className="disclosure" style={{ marginTop: "0.7rem" }}>
              <span className="tag">{lang === "es" ? "Visitante" : "Visitor"}</span>
              <span>{d.visit_note.replace("%s", visited.name)} </span>
              <form method="post" action="/api/visit" style={{ display: "inline" }}>
                <input type="hidden" name="lang" value={lang} />
                <input type="hidden" name="jurisdiction" value="" />
                <button className="btn secondary" type="submit" style={{ marginTop: "0.4rem" }}>
                  {d.visit_return}
                </button>
              </form>
            </div>
          )}
          {displayId ? (
            <h2 className="grouph">{visited ? d.seats_h_visit : d.seats_h}</h2>
          ) : (
            <p className="nopos">{d.ballot_no_residence}</p>
          )}
          <BallotSeats offices={offices} jurisdictions={jurisdictions} lang={lang} d={d} />
        </div>
        <div className="home-after">
          {displayId && (
            <details className="notes">
              <summary>{d.seats_notes_h}</summary>
              <p className="nopos">{d.ballot_note}</p>
              {!visited && residence?.level === "state" && <p className="nopos">{d.ballot_state_only_note}</p>}
              {hasUnnarrowedDistrictSeats(offices) && <p className="nopos">{d.ballot_districts_note}</p>}
              <p className="nopos">{d.ballot_addr_note}</p>
            </details>
          )}

          <div className="card" style={{ marginTop: "0.9rem" }}>
            <div className="grouph" style={{ margin: "0 0 0.3rem" }}>{d.visit_h}</div>
            <p className="nopos" style={{ margin: "0 0 0.15rem" }}>{d.visit_sub}</p>
            <p className="nopos" style={{ margin: "0 0 0.45rem", opacity: 0.7 }}>
              {lang === "es" ? "Estados Unidos" : "United States"}
            </p>
            <form method="post" action="/api/visit" className="admform" style={{ marginTop: 0 }}>
              <input type="hidden" name="lang" value={lang} />
              <select name="jurisdiction" required defaultValue="" aria-label={d.visit_h} style={{ flex: 1 }}>
                <option value="" disabled>
                  {lang === "es" ? "Elige un área" : "Choose an area"}
                </option>
                {Object.entries(
                  browsable.reduce<Record<string, typeof browsable>>((groups, j) => {
                    (groups[j.group_name] ??= []).push(j);
                    return groups;
                  }, {}),
                ).map(([groupName, items]) => (
                  <optgroup key={groupName} label={groupName}>
                    {items.map((j) => (
                      <option key={j.ocd_id} value={j.ocd_id} disabled={j.ocd_id === displayId}>
                        {j.level === "municipal" ? `    ${j.name}` : j.name}
                        {j.ocd_id === displayId ? (lang === "es" ? " (actual)" : " (current)") : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <button type="submit">{d.visit_go}</button>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
