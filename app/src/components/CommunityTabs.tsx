import Link from "next/link";
import type { Dict, Lang } from "@/lib/i18n";

/* The three Community sections as tabs, shown at the top of each section's
   list page (2026-12-01 redesign). Accountability used to be reachable only
   from a link at the bottom of the mandates page. */
export function CommunityTabs({ lang, d, active }: { lang: Lang; d: Dict; active: "debates" | "mandates" | "accountability" }) {
  const tabs = [
    { key: "debates", href: `/debates?lang=${lang}`, label: d.com_tab_debates },
    { key: "mandates", href: `/mandates?lang=${lang}`, label: d.com_tab_mandates },
    { key: "accountability", href: `/accountability?lang=${lang}`, label: d.com_tab_acct },
  ] as const;
  return (
    <nav className="tabs" aria-label={d.nav_community}>
      {tabs.map((tab) => (
        <Link key={tab.key} href={tab.href} className={tab.key === active ? "on" : ""} aria-current={tab.key === active ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
