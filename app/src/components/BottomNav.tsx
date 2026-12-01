"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { langFrom, t } from "@/lib/i18n";

const ICONS = {
  ballot: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M4 21V9l8-6 8 6v12" />
      <path d="M9 21v-7h6v7" />
    </svg>
  ),
  issues: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="9" cy="7" r="2.2" fill="var(--surface)" />
      <circle cx="15" cy="12" r="2.2" fill="var(--surface)" />
      <circle cx="7" cy="17" r="2.2" fill="var(--surface)" />
    </svg>
  ),
  community: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9h8M8 12.5h5" />
    </svg>
  ),
  me: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  ),
};

const starts = (p: string, ...roots: string[]) => roots.some((r) => p === r || p.startsWith(r + "/"));

/* Main menu. Four places, grouped by purpose (2026-12-01 redesign, was five):
     My ballot  - seats, matches, compare, candidate pages
     Issues     - the visitor's own priorities
     Community  - debates, referenda and mandates, accountability
     Me         - address, verification, notifications, support, privacy
   Every public page belongs to exactly one of them, so the highlighted item
   always says where the visitor is. On a wide screen the same menu is drawn
   in the top bar (see .bottomnav in globals.css). */
export function BottomNav() {
  const pathname = usePathname();
  const params = useSearchParams();
  const lang = langFrom(params.get("lang") ?? undefined);
  const d = t(lang);
  // The admin console has its own navigation.
  if (starts(pathname, "/admin")) return null;
  const items = [
    {
      href: `/?lang=${lang}`,
      label: d.nav_myballot,
      icon: ICONS.ballot,
      on: pathname === "/" || starts(pathname, "/matches", "/candidates", "/compare"),
    },
    { href: `/priorities?lang=${lang}`, label: d.nav_issues, icon: ICONS.issues, on: starts(pathname, "/priorities") },
    {
      href: `/debates?lang=${lang}`,
      label: d.nav_community,
      icon: ICONS.community,
      on: starts(pathname, "/debates", "/mandates", "/referenda", "/accountability"),
    },
    {
      href: `/me?lang=${lang}`,
      label: d.nav_me,
      icon: ICONS.me,
      on: starts(pathname, "/me", "/verify", "/notifications", "/subscribe", "/privacy"),
    },
  ];
  return (
    <nav className="bottomnav" aria-label={d.nav_label}>
      {items.map((it) => (
        <Link key={it.label} href={it.href} className={it.on ? "active" : ""} aria-current={it.on ? "page" : undefined}>
          {it.icon}
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
