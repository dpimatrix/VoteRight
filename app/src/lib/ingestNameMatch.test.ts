import { describe, expect, it } from "vitest";
/* The candidate ingesters are plain .mjs scripts outside the app, but their
   name-matching rule decides who appears on a voter's ballot, so it is tested
   here with the rest of the suite (audit 2026-11-28, db H4). */
import { pathToFileURL, fileURLToPath } from "node:url";

const modUrl = pathToFileURL(fileURLToPath(new URL("../../../db/ingest/name-match.mjs", import.meta.url))).href;
const load = () => import(/* @vite-ignore */ modUrl) as Promise<{
  matchIncumbent: (incumbent: string, ballot: string) => "match" | "surname_only" | "no";
  givenNamesAgree: (a: string, b: string) => boolean;
  decodeText: (b: ArrayBuffer | Uint8Array) => string;
}>;

describe("candidate ingest: is this ballot row the incumbent?", () => {
  it("does not merge a challenger whose name merely CONTAINS the incumbent's surname", async () => {
    const { matchIncumbent } = await load();
    expect(matchIncumbent("Susan Lee", "Kathleen Park")).toBe("no"); // "kathleen" contains "lee"
    expect(matchIncumbent("Susan Lee", "Lee Anderson")).toBe("no");
    expect(matchIncumbent("Tom Hill", "Phillip Hillman")).toBe("no");
  });

  it("ignores suffixes: 'Jr.' is not a surname", async () => {
    const { matchIncumbent } = await load();
    expect(matchIncumbent("Marcus White Jr.", "Dana Brown, Jr.")).toBe("no");
    expect(matchIncumbent("Marcus White Jr.", "Marcus White")).toBe("match");
  });

  it("sends a same-surname, different-given-name row to human review", async () => {
    const { matchIncumbent } = await load();
    expect(matchIncumbent("Robert Kim", "Angela Kim")).toBe("surname_only"); // a relative, or a namesake
    expect(matchIncumbent("William Smith", "Bill Smith")).toBe("surname_only"); // nickname: a person decides
  });

  it("still recognizes the real incumbent across normal ballot spellings", async () => {
    const { matchIncumbent } = await load();
    expect(matchIncumbent("Johnny Olszewski", 'John "Johnny O" Olszewski, Jr.')).toBe("match");
    expect(matchIncumbent("Jared Solomon", "Jared Solomon")).toBe("match");
    expect(matchIncumbent("Christopher Van Hollen", "Chris Van Hollen")).toBe("match");
    expect(matchIncumbent("Aruna Miller", "Miller, Aruna")).toBe("match");
    expect(matchIncumbent("J. B. Jennings", "JB Jennings")).toBe("match");
    expect(matchIncumbent("José Ramírez", "Jose Ramirez")).toBe("match");
  });

  it("decodes a Windows-1252 file instead of corrupting accented names", async () => {
    const { decodeText } = await load();
    expect(decodeText(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9]))).toBe("José"); // é as 1252
    expect(decodeText(new TextEncoder().encode("José"))).toBe("José"); // valid UTF-8 stays UTF-8
  });
});
