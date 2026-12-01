import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n";

/* The three steps of the main flow (address, priorities, matches), shown at
   the top of the home page and of the matches page, so a new visitor can see
   the order and which step is next (2026-12-01 navigation redesign). */

function Mark({ n, state, doneLabel }: { n: number; state: "done" | "now" | "later"; doneLabel: string }) {
  if (state === "done") {
    return (
      <span className="stepmark done">
        <svg viewBox="0 0 24 24" role="img" aria-label={doneLabel}>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  }
  return <span className={`stepmark ${state}`}>{n}</span>;
}

export function StepStrip({
  lang,
  d,
  residenceName,
  hasPriorities,
  matchesHref,
  compact = false,
}: {
  lang: Lang;
  d: Dict;
  residenceName: string | null;
  hasPriorities: boolean;
  /** Where "See my matches" goes; null hides the button (already on that page). */
  matchesHref: string | null;
  /** One line per step, no buttons: used above the results on /matches. */
  compact?: boolean;
}) {
  const hasAddress = residenceName !== null;
  const s1 = hasAddress ? "done" : "now";
  const s2 = hasPriorities ? "done" : hasAddress ? "now" : "later";
  const s3 = hasPriorities ? "now" : "later";
  return (
    <ol className={compact ? "steps compact" : "steps"} aria-label={d.home_sub}>
      <li className={`step ${s1}`}>
        <Mark n={1} state={s1} doneLabel={d.step_done} />
        <div className="stepbody">
          <div className="steph">{d.step_address}</div>
          {hasAddress ? (
            <div className="stepsub">
              {d.step_verified_as} <strong>{residenceName}</strong> ·{" "}
              <Link href={`/verify?lang=${lang}&change=1`}>{d.step_change}</Link>
            </div>
          ) : compact ? (
            <div className="stepsub">
              <Link href={`/verify?lang=${lang}`}>{d.verify_btn}</Link>
            </div>
          ) : (
            <>
              <div className="stepsub">{d.step_address_todo}</div>
              <Link className="btn" href={`/verify?lang=${lang}`}>
                {d.verify_btn}
              </Link>
            </>
          )}
        </div>
      </li>
      <li className={`step ${s2}`}>
        <Mark n={2} state={s2} doneLabel={d.step_done} />
        <div className="stepbody">
          <div className="steph">{d.step_prios}</div>
          {hasPriorities ? (
            <div className="stepsub">
              {d.step_prios_done} · <Link href={`/priorities?lang=${lang}`}>{d.step_edit}</Link>
            </div>
          ) : compact ? (
            <div className="stepsub">
              <Link href={`/priorities?lang=${lang}`}>{d.set_prios}</Link>
            </div>
          ) : (
            <>
              <div className="stepsub">{d.step_prios_todo}</div>
              <Link className={s2 === "now" ? "btn" : "btn secondary"} href={`/priorities?lang=${lang}`}>
                {d.set_prios}
              </Link>
            </>
          )}
        </div>
      </li>
      <li className={`step ${s3}`}>
        <Mark n={3} state={s3} doneLabel={d.step_done} />
        <div className="stepbody">
          <div className="steph">{d.step_matches}</div>
          {hasPriorities ? (
            <>
              <div className="stepsub">{d.step_matches_ready}</div>
              {matchesHref && !compact && (
                <Link className="btn" href={matchesHref}>
                  {d.step_matches_go}
                </Link>
              )}
            </>
          ) : (
            <div className="stepsub">{d.step_matches_locked}</div>
          )}
        </div>
      </li>
    </ol>
  );
}
