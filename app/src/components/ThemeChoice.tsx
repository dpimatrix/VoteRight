"use client";

import { useSyncExternalStore } from "react";

function current(): "light" | "dark" {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

const THEME_EVENT = "vr-theme-change";
function subscribe(onChange: () => void) {
  window.addEventListener(THEME_EVENT, onChange);
  return () => window.removeEventListener(THEME_EVENT, onChange);
}

/* Light / dark choice on the Me page. Same storage key and <html> attribute
   as the old header button (ThemeToggle), so a saved choice carries over. */
export function ThemeChoice({ light, dark, label }: { light: string; dark: string; label: string }) {
  // null on the server and for the first paint, then the real value.
  const mode = useSyncExternalStore<"light" | "dark" | null>(subscribe, current, () => null);
  function pick(next: "light" | "dark") {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("vr-theme", next);
    } catch {}
    window.dispatchEvent(new Event(THEME_EVENT));
  }
  return (
    <div className="seg" role="group" aria-label={label} style={{ margin: 0 }}>
      <button type="button" className={mode === "light" ? "on" : ""} aria-pressed={mode === "light"} onClick={() => pick("light")}>
        {light}
      </button>
      <button type="button" className={mode === "dark" ? "on" : ""} aria-pressed={mode === "dark"} onClick={() => pick("dark")}>
        {dark}
      </button>
    </div>
  );
}
