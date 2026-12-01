import { cookies } from "next/headers";
import {
  ballotForJurisdiction,
  filterToOwnDistricts,
  listBrowsableJurisdictions,
  userResidence,
  type StackedOffice,
} from "@/lib/jurisdictions";

/** Everything needed to draw "the seats this person sees": their verified
    residence (if any), the area they are browsing as a visitor (if any), and
    the offices to list. Moved out of app/page.tsx (2026-12-01) so the home
    page and the wide-screen side column of /matches load it the same way. */
export async function loadBallotView(userId: string | null) {
  const residence = (userId && (await userResidence(userId))) || null;
  // No default jurisdiction — a not-yet-verified user's residence is genuinely
  // unknown nationwide (see ensureUser in queries.ts). Visitor mode below still
  // works without one; only "your ballot" needs a real, verified residence.
  const residenceId = residence?.ocd_id ?? null;

  // Visitor mode: a display-only lens. Participation rights always follow
  // users.residence_jurisdiction_id in the database, never this cookie.
  const browsable = await listBrowsableJurisdictions();
  const visitCookie = (await cookies()).get("vr_visit")?.value;
  const visited = browsable.find((j) => j.ocd_id === visitCookie && j.ocd_id !== residenceId) ?? null;
  const displayId = visited ? visited.ocd_id : residenceId;

  const allOffices = displayId ? await ballotForJurisdiction(displayId) : [];
  // Narrow to the resident's own district-based seats — but only on their
  // own ballot, never while browsing another jurisdiction as a visitor: a
  // visitor's own resolved district (if they have one at all) has nothing
  // to do with the jurisdiction they're looking at.
  const offices: StackedOffice[] = visited
    ? allOffices
    : filterToOwnDistricts(allOffices, residence
        ? {
            congressional: residence.congressional_district,
            stateSenate: residence.state_senate_district,
            stateHouse: residence.state_house_district,
            countyCouncil: residence.county_council_district,
            boardOfEducation: residence.board_of_education_district,
            appellateCircuit: residence.appellate_circuit,
          }
        : null);

  // Jurisdictions in stack order (deepest first), from the rows themselves.
  const jurisdictions: { id: string; name: string }[] = [];
  for (const o of offices) {
    if (!jurisdictions.some((j) => j.id === o.jurisdiction_id)) {
      jurisdictions.push({ id: o.jurisdiction_id, name: o.jurisdiction_name });
    }
  }
  return { residence, residenceId, browsable, visited, displayId, offices, jurisdictions };
}
