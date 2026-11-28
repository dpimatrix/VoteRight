import { describe, expect, it } from "vitest";
import {
  appellateCircuitForCounty,
  COUNTY,
  currentCycleYear,
  cycleElectionHasPassed,
  generalElectionDay,
  extractCensusGeography,
  extractCoordinates,
  extractDistricts,
  filterToOwnDistricts,
  hasUnnarrowedDistrictSeats,
  nextElectionYear,
  parseDistrictNumberFromName,
  ROCKVILLE,
  resolveJurisdictionFromAddress,
  titleCaseDistrictName,
  type CensusResponse,
  type ExtractedDistricts,
  type StackedOffice,
} from "./jurisdictions";

// Shorthand for filterToOwnDistricts test inputs — most tests only care about
// one or two of the six district fields; this fills the rest with null so
// each test case only needs to name what it's actually exercising.
const districts = (overrides: Partial<ExtractedDistricts>): ExtractedDistricts => ({
  congressional: null, stateSenate: null, stateHouse: null, countyCouncil: null, boardOfEducation: null, appellateCircuit: null,
  ...overrides,
});

describe("resolveJurisdictionFromAddress (dev resolver, vendor seam)", () => {
  it("detects Rockville regardless of case or position", () => {
    expect(resolveJurisdictionFromAddress("101 Monroe St, Rockville, MD")).toBe(ROCKVILLE);
    expect(resolveJurisdictionFromAddress("101 monroe st, ROCKVILLE md")).toBe(ROCKVILLE);
  });

  it("defaults to the county for unincorporated addresses", () => {
    expect(resolveJurisdictionFromAddress("8700 Georgia Ave, Silver Spring, MD")).toBe(COUNTY);
    expect(resolveJurisdictionFromAddress("1 Main St, Bethesda, Maryland")).toBe(COUNTY);
  });

  it("does not false-positive on substrings of other words", () => {
    // \b guard: 'Rockvillegate Ln' is not the city
    expect(resolveJurisdictionFromAddress("5 Rockvillegate Ln, Olney, MD")).toBe(COUNTY);
  });
});

describe("extractCensusGeography (production resolver, pure extraction)", () => {
  const resp = (geos: Record<string, object[]> | null): CensusResponse =>
    geos === null ? { result: { addressMatches: [] } } : { result: { addressMatches: [{ geographies: geos }] } };

  it("extracts state/county FIPS and place name from a match", () => {
    expect(
      extractCensusGeography(
        resp({ Counties: [{ STATE: "24", COUNTY: "031" }], "Incorporated Places": [{ NAME: "Rockville city" }] }),
      ),
    ).toEqual({ stateFips: "24", countyFips: "031", placeName: "Rockville city" });
  });

  it("extracts a county match with no incorporated place", () => {
    expect(extractCensusGeography(resp({ Counties: [{ STATE: "24", COUNTY: "031" }] }))).toEqual({
      stateFips: "24",
      countyFips: "031",
      placeName: null,
    });
  });

  it("extracts FIPS for counties outside the pilot area just the same — whether that's a seeded jurisdiction is jurisdictionForGeography's job, not this function's", () => {
    expect(extractCensusGeography(resp({ Counties: [{ STATE: "24", COUNTY: "003" }] }))).toEqual({
      stateFips: "24",
      countyFips: "003",
      placeName: null,
    });
    expect(extractCensusGeography(resp({ Counties: [{ STATE: "11", COUNTY: "001" }] }))).toEqual({
      stateFips: "11",
      countyFips: "001",
      placeName: null,
    });
  });

  it("flags unmatchable addresses", () => {
    expect(extractCensusGeography(resp(null))).toBe("no_match");
    expect(extractCensusGeography({} as CensusResponse)).toBe("no_match");
  });

  it("flags a match missing state/county fields as unmatchable", () => {
    expect(extractCensusGeography(resp({ Counties: [{}] }))).toBe("no_match");
  });
});

// jurisdictionForGeography (which FIPS pairs are actually seeded, and municipality
// matching) hits the database directly and is deliberately not unit-tested here —
// see the plan's live end-to-end verification instead: a real address in each of
// Montgomery/Prince George's/Fairfax/Arlington/D.C. resolves to the correct seeded
// jurisdiction via /api/verify, and a non-seeded county still returns "outside".

describe("extractDistricts (D6 gap #5 — production resolver, pure extraction)", () => {
  const resp = (geos: Record<string, object[]>): CensusResponse => ({ result: { addressMatches: [{ geographies: geos }] } });

  it("extracts all three district numbers from a live-shaped response", () => {
    // Real BASENAME values observed live 2026-09-28 for a real Gaithersburg,
    // MD address (owner-reported bug: the geocoder's layer names had gone
    // stale -- "119th"/"2024" renamed to "120th"/"2026" by the Census
    // Bureau, silently degrading every resident's congressional/state
    // district narrowing to "show every district" until this was caught
    // and fixed) -- congressional 6, state senate/house 17.
    expect(
      extractDistricts(
        resp({
          "120th Congressional Districts": [{ BASENAME: "6" }],
          "2026 State Legislative Districts - Upper": [{ BASENAME: "17" }],
          "2026 State Legislative Districts - Lower": [{ BASENAME: "17" }],
        }),
      ),
    ).toEqual(districts({ congressional: "6", stateSenate: "17", stateHouse: "17" }));
  });

  it("keeps Maryland's split sub-district letter (e.g. 34A), not just the number", () => {
    expect(extractDistricts(resp({ "2026 State Legislative Districts - Lower": [{ BASENAME: "34A" }] }))).toEqual(
      districts({ stateHouse: "34A" }),
    );
  });

  it("yields null per-field, never throws, when a layer wasn't requested or the geocoder didn't cover it — a stale/renumbered layer name (Congress renumbers every 2 years, and the Bureau evidently renames these on its own schedule, not tied to inauguration day -- confirmed live 2026-09-28) degrades to this, not a crash", () => {
    expect(extractDistricts(resp({ Counties: [{ STATE: "24", COUNTY: "031" }] }))).toEqual(districts({}));
  });

  it("yields all-null for an unmatched address, same as a covered-but-empty response", () => {
    expect(extractDistricts({ result: { addressMatches: [] } })).toEqual(districts({}));
    expect(extractDistricts({} as CensusResponse)).toEqual(districts({}));
  });

  it("always leaves countyCouncil/boardOfEducation null — those are Montgomery-County-specific and filled in separately by montgomeryLocalDistricts, never from a Census layer", () => {
    expect(
      extractDistricts(resp({ "120th Congressional Districts": [{ BASENAME: "6" }] })).countyCouncil,
    ).toBeNull();
    expect(
      extractDistricts(resp({ "120th Congressional Districts": [{ BASENAME: "6" }] })).boardOfEducation,
    ).toBeNull();
  });
});

describe("extractCoordinates (feeds the Montgomery County ArcGIS lookups)", () => {
  it("extracts lon/lat from a matched address's coordinates", () => {
    expect(
      extractCoordinates({ result: { addressMatches: [{ coordinates: { x: -77.2014, y: 39.1434 } }] } }),
    ).toEqual({ lon: -77.2014, lat: 39.1434 });
  });

  it("returns null when coordinates are missing or the address didn't match — never a guessed location", () => {
    expect(extractCoordinates({ result: { addressMatches: [{}] } })).toBeNull();
    expect(extractCoordinates({ result: { addressMatches: [] } })).toBeNull();
    expect(extractCoordinates({} as CensusResponse)).toBeNull();
  });
});

describe("parseDistrictNumberFromName (the third-party County Council mirror's schema has no clean numeric field)", () => {
  it("extracts the district number from a 'District N' string", () => {
    expect(parseDistrictNumberFromName("District 3")).toBe("3");
    expect(parseDistrictNumberFromName("District 10")).toBe("10");
  });

  it("is case-insensitive and tolerant of the field's real spacing", () => {
    expect(parseDistrictNumberFromName("district 3")).toBe("3");
  });

  it("returns null for anything that isn't a 'District N' string — never guess", () => {
    expect(parseDistrictNumberFromName(null)).toBeNull();
    expect(parseDistrictNumberFromName("")).toBeNull();
    expect(parseDistrictNumberFromName("At-Large")).toBeNull();
    expect(parseDistrictNumberFromName("Sidney Katz")).toBeNull();
  });
});

describe("titleCaseDistrictName (Fairfax County's GIS source returns district names ALL CAPS)", () => {
  it("converts a single-word ALL CAPS name to Title Case", () => {
    expect(titleCaseDistrictName("BRADDOCK")).toBe("Braddock");
  });

  it("converts a multi-word ALL CAPS name, matching the office titles' own casing", () => {
    expect(titleCaseDistrictName("HUNTER MILL")).toBe("Hunter Mill");
    expect(titleCaseDistrictName("MOUNT VERNON")).toBe("Mount Vernon");
  });

  it("returns null for null — never guess", () => {
    expect(titleCaseDistrictName(null)).toBeNull();
  });
});

describe("filterToOwnDistricts (D6 gap #5 — narrows a resident's own federal/state district seats)", () => {
  const office = (title: string, level = "state"): StackedOffice => ({
    id: title, title, level, seat_count: 1, race_id: null, seats_elected: null,
    jurisdiction_id: "x", jurisdiction_name: "x", depth: 0,
    term_length_years: 4, term_start_year: null, term_start_precise: false, officeholder_name: null, officeholder_photo_url: null, officeholder_party: null,
  });

  it("keeps only the resident's own U.S. House district, drops the others in their state", () => {
    const offices = [
      office("U.S. Representative — District 8", "federal"),
      office("U.S. Representative — District 6", "federal"),
      office("U.S. Senator", "federal"),
    ];
    const result = filterToOwnDistricts(offices, districts({ congressional: "8" }));
    expect(result.map((o) => o.title)).toEqual(["U.S. Representative — District 8", "U.S. Senator"]);
  });

  it("keeps only the resident's own state senate and state house seats independently", () => {
    const offices = [
      office("State Senator — District 17"),
      office("State Senator — District 3"),
      office("State Delegate — District 34A"),
      office("State Delegate — District 34B"),
    ];
    const result = filterToOwnDistricts(offices, districts({ stateSenate: "17", stateHouse: "34A" }));
    expect(result.map((o) => o.title)).toEqual(["State Senator — District 17", "State Delegate — District 34A"]);
  });

  it("recognizes every state-legislature title variant this project's ingesters actually produce", () => {
    const offices = [
      office("State Assemblymember — District 5"), // California
      office("State Assembly Member — District 5"), // New Jersey
      office("State Representative — District 5"), // generic
    ];
    const result = filterToOwnDistricts(offices, districts({ stateHouse: "5" }));
    expect(result).toHaveLength(3);
  });

  it("narrows Montgomery County Council and Board of Education seats to the resident's own district (migration 078)", () => {
    const offices = [
      office("County Council — District 3", "county"),
      office("County Council — District 1", "county"),
      office("County Council — At-Large", "county"), // at-large: everyone gets it, never narrowed
      office("Board of Education — District 1", "school_board"),
      office("Board of Education — District 5", "school_board"),
      office("Board of Education — At-Large", "school_board"),
    ];
    const result = filterToOwnDistricts(offices, districts({ countyCouncil: "3", boardOfEducation: "1" }));
    expect(result.map((o) => o.title)).toEqual([
      "County Council — District 3",
      "County Council — At-Large",
      "Board of Education — District 1",
      "Board of Education — At-Large",
    ]);
  });

  it("shows every County Council/BOE district for a non-Montgomery resident — those fields stay null everywhere else", () => {
    const offices = [office("County Council — District 3", "county"), office("County Council — District 1", "county")];
    expect(filterToOwnDistricts(offices, districts({}))).toHaveLength(2);
  });

  it("leaves non-federal/state/Montgomery/appellate-circuit district seats untouched — PSC, state board of education, the multi-seat Appellate Court", () => {
    const offices = [
      office("Public Service Commission — District 1", "state"),
      office("State Board of Education — District 1", "state"),
      office("Maryland Appellate Court", "judicial"),
    ];
    const result = filterToOwnDistricts(offices, districts({ congressional: "1", stateSenate: "1", stateHouse: "1", countyCouncil: "1", boardOfEducation: "1", appellateCircuit: "1" }));
    expect(result).toHaveLength(3); // none dropped — this function doesn't know how to narrow these
  });

  it("narrows Maryland Supreme Court circuit seats to the resident's own circuit (2026-08-14) — a different title SHAPE than every other tier (ordinal + 'Circuit', no em dash, no literal 'District')", () => {
    const offices = [
      office("Supreme Court 1st Circuit", "judicial"),
      office("Supreme Court 7th Circuit", "judicial"),
      office("Governor", "state"), // untouched, sanity check
    ];
    const result = filterToOwnDistricts(offices, districts({ appellateCircuit: "7" }));
    expect(result.map((o) => o.title)).toEqual(["Supreme Court 7th Circuit", "Governor"]);
  });

  it("shows every Supreme Court circuit for a non-Maryland resident, or when the circuit isn't resolved", () => {
    const offices = [office("Supreme Court 1st Circuit", "judicial"), office("Supreme Court 7th Circuit", "judicial")];
    expect(filterToOwnDistricts(offices, districts({}))).toHaveLength(2);
    expect(filterToOwnDistricts(offices, null)).toHaveLength(2);
  });

  it("narrows DC's Council — Ward seats to the resident's own ward (2026-08-14) — reuses countyCouncil, a different keyword ('Ward' not 'District') on a bare 'Council' seat kind (DC has no county to prefix it with)", () => {
    const offices = [
      office("Council — Ward 2", "county"),
      office("Council — Ward 7", "county"),
      office("Mayor", "county"), // untouched, sanity check
    ];
    const result = filterToOwnDistricts(offices, districts({ countyCouncil: "2" }));
    expect(result.map((o) => o.title)).toEqual(["Council — Ward 2", "Mayor"]);
  });

  it("narrows Fairfax County's NAMED supervisor districts to the resident's own (2026-08-14) — a third title shape: the name comes BEFORE the word 'District', not a number after it", () => {
    const offices = [
      office("Board of Supervisors — Braddock District", "county"),
      office("Board of Supervisors — Hunter Mill District", "county"),
      office("Board of Supervisors — Chairman", "county"), // at-large, correctly untouched
    ];
    const result = filterToOwnDistricts(offices, districts({ countyCouncil: "Hunter Mill" }));
    expect(result.map((o) => o.title)).toEqual(["Board of Supervisors — Hunter Mill District", "Board of Supervisors — Chairman"]);
  });

  it("narrows Santa Clara County's NUMBERED supervisor districts to the resident's own (migration 111, 2026-10-02) — same 'Board of Supervisors' seat kind as Fairfax, the standard CA numbered shape instead of Fairfax's named one; real gap found self-reviewing that migration — districtFieldFor already mapped this seat kind to countyCouncil, but OWN_DISTRICT_PATTERN's own prefix list never actually included it until this fix", () => {
    const offices = [
      office("Board of Supervisors — District 1", "county"),
      office("Board of Supervisors — District 3", "county"),
    ];
    const result = filterToOwnDistricts(offices, districts({ countyCouncil: "3" }));
    expect(result.map((o) => o.title)).toEqual(["Board of Supervisors — District 3"]);
  });

  it("shows every seat in a tier when that tier's district wasn't resolved — never a guessed district hiding real seats", () => {
    const offices = [office("State Senator — District 17"), office("State Senator — District 3")];
    expect(filterToOwnDistricts(offices, districts({}))).toHaveLength(2);
    expect(filterToOwnDistricts(offices, null)).toHaveLength(2);
  });

  it("leaves at-large and non-district seats (Governor, U.S. Senator) untouched", () => {
    const offices = [office("Governor", "state"), office("U.S. Senator", "federal")];
    expect(filterToOwnDistricts(offices, districts({ congressional: "8", stateSenate: "17", stateHouse: "17" }))).toHaveLength(2);
  });
});

describe("hasUnnarrowedDistrictSeats (drives the ballot page's disclosure banner)", () => {
  const office = (title: string, level = "state"): StackedOffice => ({
    id: title, title, level, seat_count: 1, race_id: null, seats_elected: null,
    jurisdiction_id: "x", jurisdiction_name: "x", depth: 0,
    term_length_years: 4, term_start_year: null, term_start_precise: false, officeholder_name: null, officeholder_photo_url: null, officeholder_party: null,
  });

  it("is false when every district-shaped seat is one this project knows how to narrow, even if the title still says 'District'", () => {
    // A correctly-narrowed U.S. House seat still has "District 8" in its
    // title (narrowing selects the row, it doesn't rename it) — a naive
    // .includes("District") check would wrongly flag this as unnarrowed.
    const offices = [office("U.S. Representative — District 8", "federal"), office("County Council — District 3", "county")];
    expect(hasUnnarrowedDistrictSeats(offices)).toBe(false);
  });

  it("is true when a genuinely unrecognized district-shaped seat is present — e.g. a non-Montgomery county council", () => {
    const offices = [office("Public Service Commission — District 1")];
    expect(hasUnnarrowedDistrictSeats(offices)).toBe(true);
  });

  it("is false when there are no district-shaped seats at all", () => {
    expect(hasUnnarrowedDistrictSeats([office("Governor"), office("U.S. Senator", "federal")])).toBe(false);
  });

  it("is true when a RECOGNIZED pattern still has more than one row present — e.g. Council or Board of Education if that specific network lookup failed this time", () => {
    // A title match alone doesn't mean narrowing actually succeeded --
    // filterToOwnDistricts correctly falls back to "show every row" when a
    // district can't be resolved (network failure, no source, etc.), and
    // that fallback must still count as a real gap for the banner, not be
    // silently treated as "this project knows how to narrow it, so we're
    // fine" just because the title pattern matches.
    const offices = [
      office("Board of Education — District 1", "school_board"),
      office("Board of Education — District 2", "school_board"),
      office("Board of Education — District 3", "school_board"),
    ];
    expect(hasUnnarrowedDistrictSeats(offices)).toBe(true);
  });

  it("is false when a recognized pattern correctly narrowed to exactly one row per seat kind, even with multiple recognized kinds present", () => {
    const offices = [
      office("U.S. Representative — District 8", "federal"),
      office("County Council — District 3", "county"),
      office("State Senator — District 17"),
    ];
    expect(hasUnnarrowedDistrictSeats(offices)).toBe(false);
  });

  it("catches a genuinely unnarrowed Supreme Court circuit slate (2026-08-14) — title has no literal 'District' word, needs its own pre-filter branch, not just .includes('District')", () => {
    const offices = [office("Supreme Court 1st Circuit", "judicial"), office("Supreme Court 2nd Circuit", "judicial")];
    expect(hasUnnarrowedDistrictSeats(offices)).toBe(true);
  });

  it("is false when Supreme Court circuit seats narrowed to exactly one row", () => {
    expect(hasUnnarrowedDistrictSeats([office("Supreme Court 7th Circuit", "judicial")])).toBe(false);
  });

  it("is true for a circuit-shaped title this project doesn't recognize (ordinal + 'Circuit', but not literally 'Supreme Court')", () => {
    expect(hasUnnarrowedDistrictSeats([office("District Court 3rd Circuit", "judicial")])).toBe(true);
  });

  it("catches an unnarrowed DC Ward slate — title has no literal 'District' word either, same pre-filter gap Supreme Court circuits had", () => {
    const offices = [office("Council — Ward 2", "county"), office("Council — Ward 7", "county")];
    expect(hasUnnarrowedDistrictSeats(offices)).toBe(true);
  });

  it("is false when DC Ward seats narrowed to exactly one row", () => {
    expect(hasUnnarrowedDistrictSeats([office("Council — Ward 2", "county")])).toBe(false);
  });

  it("catches an unnarrowed Fairfax named-district slate, and is false once narrowed to one — the at-large Chairman seat is correctly never counted", () => {
    const offices = [
      office("Board of Supervisors — Braddock District", "county"),
      office("Board of Supervisors — Hunter Mill District", "county"),
      office("Board of Supervisors — Chairman", "county"),
    ];
    expect(hasUnnarrowedDistrictSeats(offices)).toBe(true);
    expect(
      hasUnnarrowedDistrictSeats([office("Board of Supervisors — Braddock District", "county"), office("Board of Supervisors — Chairman", "county")]),
    ).toBe(false);
  });
});

describe("appellateCircuitForCounty (Maryland's 7 appellate judicial circuits, Md. Constitution Art. IV §14 — pure county-FIPS lookup, no GIS query)", () => {
  it("maps a few known counties to their real circuit", () => {
    expect(appellateCircuitForCounty("031")).toBe("7"); // Montgomery
    expect(appellateCircuitForCounty("510")).toBe("6"); // Baltimore City
    expect(appellateCircuitForCounty("033")).toBe("4"); // Prince George's
    expect(appellateCircuitForCounty("011")).toBe("1"); // Caroline (1st circuit's 9-county group)
  });

  it("returns null for a county not in the lookup (non-Maryland, or a bad FIPS) — never guess", () => {
    expect(appellateCircuitForCounty("999")).toBeNull();
    expect(appellateCircuitForCounty(null)).toBeNull();
  });
});

describe("nextElectionYear (2026-08-14 fix — 'On your ballot in 2026' used to be claimed unconditionally)", () => {
  it("is null when no term has ever been ingested for the office — never guess a year from nothing", () => {
    expect(nextElectionYear(null, 4)).toBeNull();
  });

  it("computes the election year as term_start_year + term_length_years - 1, not a plain sum", () => {
    // President Trump: term_start 2025-01-20, 4-year term -- next real
    // election is 2028 (2025 + 4 = 2029 would be one year late: the
    // election happens the year BEFORE the new term's inauguration).
    expect(nextElectionYear(2025, 4)).toBe(2028);
  });

  it("lands on the 2026 cycle for a seat genuinely up that year (e.g. a governor elected in step with it)", () => {
    expect(nextElectionYear(2023, 4)).toBe(2026);
  });

  it("a term that began in December began in its own election year (audit M13)", () => {
    // Montgomery County officials: elected November 2022, sworn in December 2022, next up 2026.
    expect(nextElectionYear(2022, 4, 12)).toBe(2026);
    expect(nextElectionYear(2023, 4, 1)).toBe(2026);
    expect(nextElectionYear(2022, 4)).toBe(2025); // month unknown: the old January formula
  });
});

describe("current election cycle is derived from the calendar, not a constant (audit M13)", () => {
  it("knows general election day: first Tuesday after the first Monday of November", () => {
    expect(generalElectionDay(2026).toISOString().slice(0, 10)).toBe("2026-11-03");
    expect(generalElectionDay(2028).toISOString().slice(0, 10)).toBe("2028-11-07");
    expect(generalElectionDay(2022).toISOString().slice(0, 10)).toBe("2022-11-08");
    expect(generalElectionDay(2032).toISOString().slice(0, 10)).toBe("2032-11-02");
  });

  it("stays on the cycle through the results period, then rolls over by itself", () => {
    expect(currentCycleYear(new Date("2026-06-01T12:00:00Z"))).toBe(2026);
    expect(currentCycleYear(new Date("2026-11-28T12:00:00Z"))).toBe(2026); // results period
    expect(currentCycleYear(new Date("2027-01-15T12:00:00Z"))).toBe(2028);
    expect(currentCycleYear(new Date("2027-07-01T12:00:00Z"))).toBe(2028);
    expect(currentCycleYear(new Date("2028-01-01T00:00:00Z"))).toBe(2028);
  });

  it("does not call the election over while polls are open anywhere in the US", () => {
    expect(cycleElectionHasPassed(new Date("2026-11-03T23:00:00Z"))).toBe(false); // election evening, Eastern
    expect(cycleElectionHasPassed(new Date("2026-11-04T08:00:00Z"))).toBe(false); // still Nov 3 in American Samoa
    expect(cycleElectionHasPassed(new Date("2026-11-04T12:00:00Z"))).toBe(true);
    expect(cycleElectionHasPassed(new Date("2027-03-01T00:00:00Z"))).toBe(false); // 2028 cycle, not yet held
  });

  it("a 6-year Senate term started off-cycle lands on neither 2026 nor a round number", () => {
    expect(nextElectionYear(2023, 6)).toBe(2028);
  });
});
