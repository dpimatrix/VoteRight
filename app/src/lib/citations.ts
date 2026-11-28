import { db } from "./db";

/* One writer for citations created by the app (audit 2026-11-28, M2).

   Before this, every writer filled archive_url with a hand-built
   "https://web.archive.org/web/0/<url>" string. Nothing asked the Wayback
   Machine to capture the page, yet the UI showed "archived" because the
   column was not NULL. Now archive_url stays NULL until a capture really
   returned a timestamped snapshot URL, and published_at is only set when the
   caller knows the source's own date (it is never defaulted to today). */

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
}

const SNAPSHOT_RE = /^https:\/\/web\.archive\.org\/web\/\d{14}\//;

/** Pure: the snapshot URL when `finalUrl` is a real timestamped capture, else null. */
export function snapshotUrl(finalUrl: string | null | undefined): string | null {
  return finalUrl && SNAPSHOT_RE.test(finalUrl) ? finalUrl : null;
}

/** Ask the Wayback Machine to save the page. Returns the timestamped snapshot
    URL, or null when the capture did not happen (never a guessed URL). */
export async function captureSnapshot(url: string, timeoutMs = 60_000): Promise<string | null> {
  try {
    const res = await fetch(`https://web.archive.org/save/${url}`, {
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": "VoteRight-civic-archiver/1.0 (see repo dpimatrix/VoteRight)" },
    });
    return res.ok ? snapshotUrl(res.url) : null;
  } catch {
    return null;
  }
}

/** Insert a citation with no archive copy claimed, then try a capture in the
    background. A failed capture leaves archive_url NULL; the scheduled
    `db/archive-pending.mjs` job retries those rows. */
export async function insertCitation(
  q: Queryable,
  c: { url: string; title?: string | null; publisher?: string | null; publishedAt?: string | null },
): Promise<string> {
  const { rows } = await q.query(
    `INSERT INTO citations (url, archive_url, title, publisher, published_at)
     VALUES ($1, NULL, $2, $3, $4::date) RETURNING id`,
    [c.url, c.title ?? null, c.publisher ?? null, c.publishedAt || null],
  );
  const id = rows[0].id as string;
  if (process.env.NODE_ENV === "production") {
    // Delayed so a surrounding transaction has committed before the UPDATE runs.
    const t = setTimeout(() => {
      void captureSnapshot(c.url).then((snap) =>
        snap ? db().query(`UPDATE citations SET archive_url = $2 WHERE id = $1 AND archive_url IS NULL`, [id, snap]) : null,
      ).catch(() => null);
    }, 5_000);
    t.unref?.();
  }
  return id;
}
