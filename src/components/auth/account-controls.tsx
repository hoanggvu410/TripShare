"use client";

import { useState, useSyncExternalStore } from "react";
import { signOut } from "next-auth/react";

import { Button } from "@/components/ui/button";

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

export function ThemeControl() {
  const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, () => "system");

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

  return (
    <label className="grid gap-2 text-sm font-semibold">
      <span>Appearance</span>
      <select
        value={theme}
        onChange={(event) => updateTheme(event.target.value as ThemePreference)}
        className="min-h-11 rounded-control border border-border bg-surface px-3 text-sm outline-none hover:border-primary/35 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/25"
      >
        <option value="system">Match device</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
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
        await signOut({ redirectTo: "/login" });
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
