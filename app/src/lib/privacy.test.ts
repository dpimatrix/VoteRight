import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { APPEAL_DAYS, dueAt, RESPONSE_DAYS, USER_DATA_TABLES } from "./privacy";

describe("MODPA statutory clock", () => {
  const t0 = Date.UTC(2026, 6, 18); // 2026-07-18

  it("standard requests are due in 45 days", () => {
    expect(RESPONSE_DAYS).toBe(45);
    expect(dueAt(t0, "access").toISOString().slice(0, 10)).toBe("2026-09-01");
    expect(dueAt(t0, "deletion").getTime() - t0).toBe(45 * 86_400_000);
  });

  it("appeals are due in 60 days", () => {
    expect(APPEAL_DAYS).toBe(60);
    expect(dueAt(t0, "appeal").getTime() - t0).toBe(60 * 86_400_000);
  });
});

/* Audit 2026-11-28 (M7): deletion silently skipped tables added after it was
   written. This reads the canonical schema and fails when a table that points
   at users(id) has no entry in USER_DATA_TABLES -- adding such a table now
   forces a decision about what "delete my data" does to it. */
describe("deletion covers every table that holds a user id", () => {
  const schema = readFileSync(fileURLToPath(new URL("../../../docs/SCHEMA.sql", import.meta.url)), "utf8");
  const referencing = new Set<string>();
  // CREATE TABLE blocks
  for (const m of schema.matchAll(/CREATE TABLE (\w+) \(([\s\S]*?)\n\);/g)) {
    if (/REFERENCES users\(id\)/.test(m[2])) referencing.add(m[1]);
  }
  // columns added later with ALTER TABLE
  for (const m of schema.matchAll(/ALTER TABLE (\w+)\s+ADD (?:COLUMN|CONSTRAINT)[^;]*REFERENCES users\(id\)/g)) {
    referencing.add(m[1]);
  }

  it("finds the user-linked tables in the schema", () => {
    expect(referencing.size).toBeGreaterThan(20);
    expect(referencing.has("voter_priorities")).toBe(true);
  });

  it("has a deletion decision for each of them", () => {
    const undecided = [...referencing].filter((t) => !(t in USER_DATA_TABLES));
    expect(undecided).toEqual([]);
  });
});
