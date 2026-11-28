#!/usr/bin/env node
// Wayback capture utility (docs/DATA-OPS.md D2). Best-effort, rate-limit-aware:
// asks the Internet Archive to save a URL and prints the archive URL. Used
// sparingly and deliberately — §2.3 surfaces (integrity flags, promise status
// changes) REQUIRE an archived copy before publication; bulk vote ingestion
// does not (the county dataset and LIMS PDFs are the durable source there).
//
// Usage: node db/ingest/wayback.mjs <url>

const target = process.argv[2];
if (!target) {
  console.error("usage: node db/ingest/wayback.mjs <url>");
  process.exit(2);
}
try {
  const res = await fetch(`https://web.archive.org/save/${target}`, {
    method: "GET",
    redirect: "follow",
    signal: AbortSignal.timeout(60000),
    headers: { "User-Agent": "VoteRight-civic-archiver/1.0 (see repo dpimatrix/VoteRight)" },
  });
  // The SPN endpoint redirects to /web/<timestamp>/<url> on success. Only a
  // timestamped snapshot is evidence that the page was captured (audit db M7):
  // the timestampless form this script used to print on failure points at
  // "the latest snapshot, if any", which may not exist and can change later.
  if (res.ok && /^https:\/\/web\.archive\.org\/web\/\d{14}\//.test(res.url)) {
    console.log(res.url);
  } else {
    console.error(`no snapshot captured (HTTP ${res.status}); leave archive_url NULL and retry`);
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`save failed (${e.message}); leave archive_url NULL and retry`);
  process.exitCode = 1;
}
