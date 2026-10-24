"use client";

import { useState, useSyncExternalStore } from "react";
import { signOut } from "next-auth/react";

import { Button } from "@/shared/ui/button";

type ThemePreference = "system" | "light" | "dark";
const THEME_EVENT = "tripshare-theme-change";

function subscribeToTheme(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_EVENT, callback);
  };
}

function getThemeSnapshot(): ThemePreference {
  const stored = window.localStorage.getItem("tripshare-theme");
  return stored === "light" || stored === "dark" ? stored : "system";
}

function updateTheme(value: ThemePreference) {
  if (value === "system") {
    window.localStorage.removeItem("tripshare-theme");
    document.documentElement.removeAttribute("data-theme");
  } else {
    window.localStorage.setItem("tripshare-theme", value);
    document.documentElement.dataset.theme = value;
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

const THEME_OPTIONS: Array<[ThemePreference, string]> = [
  ["system", "Match device"],
  ["light", "Light"],
  ["dark", "Dark"],
];

export function ThemeControl() {
  const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, () => "system");

  return (
    <div
      role="radiogroup"
      aria-label="Appearance"
      className="inline-flex flex-wrap gap-1 rounded-control bg-surface-muted p-1"
    >
      {THEME_OPTIONS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          onClick={() => updateTheme(value)}
          className={
            theme === value
              ? "min-h-10 rounded-[0.625rem] bg-surface px-4 text-sm font-semibold text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              : "min-h-10 rounded-[0.625rem] px-4 text-sm font-semibold text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          }
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  return (
    <Button
      type="button"
      variant="secondary"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await signOut({ redirectTo: "/discover" });
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
