import Link from "next/link";
import { NotificationBell } from "./NotificationBell";
import { t, type Lang } from "@/lib/i18n";

/* Top bar: wordmark, notifications, language. The light/dark switch moved to
   the Me page (2026-12-01 redesign). The language switch stays here on
   purpose: a Spanish speaker must be able to find it on the first screen.
   On a wide screen the main menu is drawn in the middle of this bar. */
export function SiteHeader({ lang, path }: { lang: Lang; path: string }) {
  const other = lang === "en" ? "es" : "en";
  const d = t(lang);
  return (
    <div className="topbar">
      <Link href={`/?lang=${lang}`} className="wordmark">
        VoteRight<small>{d.county}</small>
      </Link>
      <span className="spacer" />
      <NotificationBell lang={lang} label={d.notif_bell_label} />
      <Link
        className="iconbtn"
        href={`${path}${path.includes("?") ? "&" : "?"}lang=${other}`}
        aria-label={d.lang_other}
      >
        {other.toUpperCase()}
      </Link>
    </div>
  );
}
