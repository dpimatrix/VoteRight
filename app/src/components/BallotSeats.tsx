import Link from "next/link";
import { Chev } from "@/components/Chev";
import { PolAvatar } from "@/components/PolAvatar";
import { t, tf } from "@/lib/i18n";
import { currentCycleYear, cycleElectionHasPassed, nextElectionYear, type StackedOffice } from "@/lib/jurisdictions";

/* The list of seats an address elects, grouped by level of government.
   Moved out of app/page.tsx (2026-12-01 navigation redesign) so the home
   page and the wide-screen side column of /matches draw the same list.
   Each group is a <details> so a long ballot starts folded. */

export const dynamic = "force-dynamic";

// Some jurisdictions elect their school board and judiciary separately from
// general county government — where seeded offices carry those levels, they get
// their own sub-heading instead of one flat list. Not every jurisdiction has all
// three (a jurisdiction with no judicial-level offices just skips that group).
const SUB_GROUP_LEVELS = ["county", "school_board", "judicial"] as const;
const SUB_GROUP_LABELS: Record<(typeof SUB_GROUP_LEVELS)[number], { en: string; es: string } | null> = {
  county: null, // uses the jurisdiction's own name instead of a fixed label
  school_board: { en: "School board", es: "Junta escolar" },
  judicial: { en: "Judicial", es: "Judicial" },
};

/** "On your ballot in 2028" before election day; "Election held in 2026"
    during the results period after it (audit M13: the year was typed into the
    translation string and never changed). */
function onBallotText(d: ReturnType<typeof t>): string {
  return tf(cycleElectionHasPassed() ? d.on_ballot_past : d.on_ballot, { year: currentCycleYear() });
}

function officeCode(title: string): string {
  if (title.includes("At-Large")) return "AL";
  if (title.includes("District")) return "D" + (title.match(/District (\d+)/)?.[1] ?? "");
  if (title.includes("Executive")) return "CE";
  if (title.includes("Sheriff")) return "SH";
  if (title.includes("Attorney")) return "SA";
  if (title.includes("Clerk")) return "CL";
  if (title.includes("Register")) return "RW";
  if (title.includes("Education")) return "BE";
  if (title.includes("Judges")) return "CJ";
  if (title.includes("Mayor")) return "MY";
  if (title.includes("City Council")) return "CC";
  return title.slice(0, 2).toUpperCase();
}

function SeatRow({ o, lang, d, activeRaceId }: { o: StackedOffice; lang: "en" | "es"; d: ReturnType<typeof t>; activeRaceId?: string | null }) {
  const tracked = o.race_id !== null;
  const seatSuffix = o.seat_count > 1 ? ` · ${o.seat_count} ${lang === "es" ? "escaños" : "seats"}` : "";
  const icon = <span className="seat-ic">{officeCode(o.title)}</span>;
  // Officeholder thumbnail pilot (2026-08-14, widened twice same day):
  // swaps the plain office-code badge for the actual current
  // officeholder's photo (or initials, via PolAvatar's own monogram
  // fallback) and shows their name + party underneath the title.
  //
  // Two gates, both load-bearing:
  //  - officeholder_name must exist -- not congress_sourced, which is
  //    about a completely different question (is term_start's semantics
  //    safe to use for the offCycle date math below) and was too narrow a
  //    proxy for "do we know who holds this seat."
  //  - seat_count must be exactly 1. The underlying query picks a
  //    single "most recent term_start" row per office; for a genuinely
  //    multi-seat office (County Council At-Large's 4 seats, the
  //    Appellate Court's 14) that's just ONE of several current holders,
  //    picked arbitrarily -- showing their face as if they represent the
  //    whole seat would be actively misleading, not just incomplete, so
  //    multi-seat offices always keep the plain code badge regardless of
  //    tracked/judicial status.
  //
  // Owner decision 2026-08-14: shown on EVERY seat type now, including
  // tracked (contested-race) and judicial ones -- this is deliberately
  // the sitting OFFICEHOLDER's photo, never a specific candidate's, so it
  // doesn't pick a side among challengers the way showing one candidate's
  // face would; a judge's photo carries no match-score implication
  // either, so it doesn't conflict with judicial seats' "no scoring"
  // policy. Superseded the previous tracked/judicial exclusion.
  const hasOfficeholder = o.seat_count === 1 && !!o.officeholder_name;
  const avatar = hasOfficeholder ? (
    <PolAvatar name={o.officeholder_name!} photoUrl={o.officeholder_photo_url} size={40} />
  ) : (
    icon
  );
  // The photo alone doesn't say who it's a photo OF -- a name right under
  // the title is what actually makes it useful, not just decorative. Party
  // is documented public record for a sitting officeholder (not an
  // editorial judgment the way a match score is), so it's shown plainly
  // as a letter -- no red/blue color-coding, which this app has no
  // existing convention for and would risk reading as taking a side.
  const holderName = hasOfficeholder ? (
    <span className="sholder">
      {o.officeholder_name}
      {o.officeholder_party ? ` (${o.officeholder_party})` : ""}
    </span>
  ) : null;
  if (o.level === "judicial") {
    // Always "on ballot" text here regardless of `tracked` -- judicial
    // seats are never municipal, and the tracked||non-municipal condition
    // used below is therefore always true for this branch (TS narrows
    // o.level to the literal "judicial" inside this block, which is why
    // that condition can't just be inlined here the way it is below).
    const meta = onBallotText(d) + seatSuffix;
    return (
      <div className="seat wrap">
        {avatar}
        <span className="sname">
          {o.title}
          {holderName}
          <span className="smeta">{meta}</span>
        </span>
        <span className="chip band bnull">⚖ {d.judicial}</span>
        <span className="snote">{d.jud_note}</span>
      </div>
    );
  }
  // An untracked non-municipal seat used to always claim "On your ballot in
  // 2026" -- true for most county seats (which is why that default still
  // applies below), but flatly wrong for offices with multi-year terms not
  // up this cycle: the President (next election 2028), a governor elected
  // off-cycle from this project's home state, etc. Real, live bug
  // (2026-08-14) -- a resident's ballot told them offices were up for
  // election that plainly weren't.
  //
  // term_length_years > 2 excludes House seats on purpose, not as an
  // approximation: a 2-year term is ALWAYS up next cycle regardless of
  // when the incumbent was first elected, so no date math is even needed
  // there. term_start_precise (migration 081) gates everything else --
  // widened same day from a narrower congress_sourced check after
  // auditing found the SAME "continuous tenure, not current term"
  // unreliability isn't just a Congress problem (Governors' migration
  // discloses the identical caveat; most other hand-verified migrations'
  // sourcing is simply unclear either way). Defaults false (untrusted) at
  // the data layer -- only President/VP are currently marked precise, a
  // genuinely unambiguous case. Untrusted offices fall back to the same
  // "on ballot" assumption as before any of today's fixes, honestly
  // disclosing nothing rather than confidently claiming a wrong year.
  const nextYear = nextElectionYear(o.term_start_year, o.term_length_years, o.term_start_precise ? (o.term_start_month ?? null) : null);
  const offCycle =
    o.level !== "municipal" &&
    !tracked &&
    o.term_length_years > 2 &&
    o.term_start_precise &&
    nextYear !== null &&
    nextYear !== currentCycleYear();
  if (offCycle) {
    return (
      <div className="seat">
        {avatar}
        <span className="sname">
          {o.title}
          {holderName}
          <span className="smeta">{d.next_election_note.replace("%s", String(nextYear)) + seatSuffix}</span>
        </span>
        <span className="chip band bnull">{d.off_cycle}</span>
      </div>
    );
  }
  const meta = (tracked || o.level !== "municipal" ? onBallotText(d) : tf(d.no_race_this_cycle, { year: currentCycleYear() })) + seatSuffix;
  if (!tracked) {
    return (
      <div className="seat">
        {avatar}
        <span className="sname">
          {o.title}
          {holderName}
          <span className="smeta">{meta}</span>
        </span>
        <span className="chip band bnull">{d.later}</span>
      </div>
    );
  }
  return (
    <Link
      className={o.race_id === activeRaceId ? "seat active" : "seat"}
      aria-current={o.race_id === activeRaceId ? "true" : undefined}
      href={`/matches?race=${o.race_id}&lang=${lang}`}
    >
      {avatar}
      <span className="sname">
        {o.title}
        {holderName}
        <span className="smeta">{meta}</span>
      </span>
      <span className="chip band b2">{d.tracked}</span>
      <Chev />
    </Link>
  );
}

function Group({
  label,
  rows,
  lang,
  d,
  activeRaceId,
  forceOpen,
}: {
  label: string;
  rows: StackedOffice[];
  lang: "en" | "es";
  d: ReturnType<typeof t>;
  activeRaceId?: string | null;
  forceOpen: boolean;
}) {
  const open = forceOpen || (!!activeRaceId && rows.some((o) => o.race_id === activeRaceId));
  return (
    <details className="seatgrp" open={open}>
      <summary>
        <span className="gname">{label}</span>
        <span className="gcount">{rows.length === 1 ? d.seat_one : tf(d.seat_many, { n: rows.length })}</span>
        <Chev />
      </summary>
      {rows.map((o) => (
        <SeatRow key={o.id} o={o} lang={lang} d={d} activeRaceId={activeRaceId} />
      ))}
    </details>
  );
}

export function BallotSeats({
  offices,
  jurisdictions,
  lang,
  d,
  activeRaceId = null,
}: {
  offices: StackedOffice[];
  jurisdictions: { id: string; name: string }[];
  lang: "en" | "es";
  d: ReturnType<typeof t>;
  activeRaceId?: string | null;
}) {
  // Same grouping the home page has always used: one group per jurisdiction,
  // except that school-board and judicial seats get their own group. Every
  // office lands in exactly one group (the 2026-08-14 fix: offices at other
  // levels of a jurisdiction that also has sub-groups must not be dropped).
  const groups: { key: string; label: string; rows: StackedOffice[] }[] = [];
  for (const j of jurisdictions) {
    const rows = offices.filter((o) => o.jurisdiction_id === j.id);
    const hasSubGroups = rows.some((o) => (SUB_GROUP_LEVELS as readonly string[]).includes(o.level));
    if (!hasSubGroups) {
      groups.push({ key: j.id, label: j.name, rows });
      continue;
    }
    const other = rows.filter((o) => !(SUB_GROUP_LEVELS as readonly string[]).includes(o.level));
    if (other.length > 0) groups.push({ key: j.id, label: j.name, rows: other });
    for (const level of SUB_GROUP_LEVELS) {
      const lv = rows.filter((o) => o.level === level);
      if (lv.length === 0) continue;
      const label = SUB_GROUP_LABELS[level];
      groups.push({ key: `${j.id}:${level}`, label: label ? label[lang] : j.name, rows: lv });
    }
  }
  const shown = groups.filter((g) => g.rows.length > 0);
  return (
    <>
      {shown.map((g) => (
        <Group key={g.key} label={g.label} rows={g.rows} lang={lang} d={d} activeRaceId={activeRaceId} forceOpen={shown.length === 1} />
      ))}
    </>
  );
}
