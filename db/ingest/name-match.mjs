// Shared, pure name matching for the candidate ingesters (audit 2026-11-28, db H4).
//
// The ingesters used to decide "this ballot row IS that incumbent" with
//   ballotName.toLowerCase().includes(incumbentLastToken)
// -- a substring test with no word boundary and no first-name check. Real
// consequences of that rule:
//   * incumbent "Susan Lee", challenger "Kathleen Park": "kathleen" contains
//     "lee", so the challenger's row was attached to the incumbent and the
//     challenger never appeared on the ballot;
//   * an incumbent stored as "... White Jr." has last token "jr.", so ANY
//     ballot name containing "Jr." matched;
//   * a retiring incumbent's relative with the same surname was recorded as
//     the incumbent.
// The run still logged "succeeded" and counted the merge as a good outcome.
//
// Rule now: the surname must match as a WHOLE token (suffixes and quoted
// nicknames set aside), AND the given name must agree. A surname match with a
// different given name is reported as "surname_only" so the caller can send
// it to human review instead of guessing either way.

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v", "esq", "md", "phd"]);

/** Lowercased name tokens with punctuation, quoted nicknames and parentheticals
    set aside. Returns { tokens, nicknames }. */
export function parseName(name) {
  const nicknames = [];
  let s = String(name ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "");
  s = s.replace(/["“”']([^"“”']{1,30})["“”']/g, (_m, nick) => { nicknames.push(...tokenize(nick)); return " "; });
  s = s.replace(/\(([^)]{1,30})\)/g, (_m, nick) => { nicknames.push(...tokenize(nick)); return " "; });
  return { tokens: tokenize(s).filter((t) => !SUFFIXES.has(t)), nicknames };
}

function tokenize(s) {
  return s.toLowerCase().replace(/[.,]/g, " ").split(/\s+/).map((t) => t.replace(/[^a-z'-]/g, "")).filter(Boolean);
}

/** Do two given names plausibly name the same person? Equal, an initial of the
    other, or one a prefix of the other with at least 3 letters (Chris /
    Christopher, John / Johnny). Deliberately not a nickname dictionary:
    Bill / William is NOT matched here and goes to human review. */
export function givenNamesAgree(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length === 1 || b.length === 1) return a[0] === b[0];
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.startsWith(short);
}

/** Compare a stored incumbent name with a ballot name.
    "match"        same surname (whole token) and agreeing given name
    "surname_only" same surname, given name differs or is missing -> human review
    "no"           different surname */
export function matchIncumbent(incumbentName, ballotName) {
  const inc = parseName(incumbentName);
  const bal = parseName(ballotName);
  if (inc.tokens.length === 0 || bal.tokens.length === 0) return "no";
  const surname = inc.tokens[inc.tokens.length - 1];
  // Whole-token match; a hyphenated ballot surname matches on either part
  // ("Smith-Jones" vs stored "Jones") only as surname_only below.
  const balSurname = bal.tokens[bal.tokens.length - 1];
  const exactSurname = balSurname === surname;
  const partSurname = !exactSurname && (balSurname.split("-").includes(surname) || surname.split("-").includes(balSurname));
  // A ballot name written "Last, First" puts the surname first.
  const lastFirst = !exactSurname && !partSurname && /,/.test(String(ballotName)) && bal.tokens[0] === surname;
  if (!exactSurname && !partSurname && !lastFirst) return "no";
  if (inc.tokens.length < 2) return "surname_only";

  const incGiven = [inc.tokens[0], ...inc.nicknames];
  const balGiven = lastFirst ? [bal.tokens[1], ...bal.nicknames] : [bal.tokens[0], ...bal.nicknames];
  const agree = incGiven.some((a) => balGiven.some((b) => givenNamesAgree(a, b)));
  return agree && !partSurname ? "match" : "surname_only";
}

/** Decode a fetched text file: UTF-8 if valid, otherwise Windows-1252 (state
    election CSVs are sometimes exported from Excel that way; decoding those as
    UTF-8 damaged accented names, failed the name match and created duplicate
    politicians -- audit db L8). */
export function decodeText(buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}
