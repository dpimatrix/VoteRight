import Link from "next/link";
import { BallotSeats } from "@/components/BallotSeats";
import { MatchResultsList } from "@/components/MatchResultsList";
import { SiteHeader } from "@/components/SiteHeader";
import { StepStrip } from "@/components/StepStrip";
import { currentUserId } from "@/lib/anon";
import { loadBallotView } from "@/lib/ballotView";
import { langFrom, t, tf } from "@/lib/i18n";
import { ownRaceIds } from "@/lib/jurisdictions";
import { matchesForRace, toPublicResults } from "@/lib/matches";
import { isSampleData, races } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string; race?: string }>;
}) {
  const sp = await searchParams;
  const lang = langFrom(sp.lang);
  const d = t(lang);
  const userId = await currentUserId();
  // Scope the race picker to what's actually on this resident's own ballot
  // (same narrowing the Ballot page/API apply) instead of every race in the
  // system — null when residence is unknown, which shows everything, same
  // as before. See ownRaceIds's doc comment.
  const ownIds = await ownRaceIds(userId);
  const allRacesRaw = await races();
  const allRaces = ownIds ? allRacesRaw.filter((r) => ownIds.has(r.id)) : allRacesRaw;
  const sample = await isSampleData();
  const raceId = sp.race ?? allRaces[0]?.id;
  const race = allRaces.find((r) => r.id === raceId);

  const data = userId && raceId ? await matchesForRace(raceId, userId) : null;
  const hasPriorities = (data?.priorities.length ?? 0) >= 3;
  // The visitor's seat list, drawn beside the results on a wide screen only
  // (hidden by CSS on a phone, where the home page is the list).
  const view = await loadBallotView(userId);
  const showSide = view.offices.length > 0;

  return (
    <>
      <SiteHeader lang={lang} path={`/matches?race=${raceId ?? ""}`} />
      <div className={showSide ? "pagepad wide twopane" : "pagepad"}>
        {showSide && (
          <aside className="pane-side" aria-label={view.visited ? d.seats_h_visit : d.seats_h}>
            <h2 className="grouph">{view.visited ? d.seats_h_visit : d.seats_h}</h2>
            <BallotSeats offices={view.offices} jurisdictions={view.jurisdictions} lang={lang} d={d} activeRaceId={raceId ?? null} />
          </aside>
        )}
        <div className="pane-main">
        <p className="backline">
          <Link href={`/?lang=${lang}`}>← {d.nav_myballot}</Link>
          {race ? ` › ${race.title}` : ""}
        </p>
        <StepStrip lang={lang} d={d} residenceName={view.residence ? view.residence.name : null} hasPriorities={hasPriorities} matchesHref={null} compact />
        <h1 className="pagetitle">{d.matches_h}</h1>
        <p className="sub">{d.matches_p}</p>
        <div className="seg racepick">
          {allRaces.map((r) => (
            <Link
              key={r.id}
              className={r.id === raceId ? "on" : ""}
              href={`/matches?race=${r.id}&lang=${lang}`}
            >
              {r.title.replace("County Council — ", lang === "es" ? "Concejo — " : "Council — ")}
            </Link>
          ))}
        </div>
        {race && (
          <p className="sub">
            {race.seats_elected > 1 ? tf(d.seats_multi, { n: race.seats_elected }) : d.open_seat}
          </p>
        )}
        <div className="disclosure">
          <span className="tag">{sample ? (lang === "es" ? "Muestra" : "Sample") : lang === "es" ? "Datos" : "Data"}</span>
          <span>{sample ? d.sample : d.realdata_note}</span>
        </div>

        {!hasPriorities ? (
          <>
            <p className="nopos">{d.need_more}</p>
            <Link className="btn" href={`/priorities?race=${raceId}&lang=${lang}`}>
              {d.set_prios}
            </Link>
          </>
        ) : (
          <MatchResultsList
            // Found live 2026-08-29: this used to pass the full results
            // (including each candidate's raw aggregate score) straight to
            // a client component -- Next.js serializes every prop crossing
            // that boundary into the RSC payload sent to the browser, so
            // the raw number was reaching the client here regardless of
            // whether MatchResultsList chose to render it. See
            // toPublicResults's own comment in lib/matches.ts.
            results={toPublicResults(data!.results)}
            priorities={data!.priorities}
            d={d}
            lang={lang}
            raceId={raceId!}
          />
        )}
        </div>
      </div>
    </>
  );
}
