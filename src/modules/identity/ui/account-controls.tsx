"use client";

import { useState, useSyncExternalStore } from "react";
import { signOut } from "next-auth/react";

import { identityMessages } from "@/modules/identity/ui/messages";
import { writeSignedInHint } from "@/modules/identity/ui/viewer";
import { useMessages } from "@/shared/i18n/locale-provider";
import { clearOfflineData } from "@/shared/offline/clear-offline-data";

import { Button } from "@/shared/ui/button";

// Light is the default and is never stored; only an explicit "dark" choice is saved.
type ThemePreference = "light" | "dark";
const THEME_EVENT = "tripshare-theme-change";

/** Lắng nghe thay đổi giao diện sáng tối. */
function subscribeToTheme(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_EVENT, callback);
  };
}

/** Đọc giao diện đang chọn. */
function getThemeSnapshot(): ThemePreference {
  return window.localStorage.getItem("tripshare-theme") === "dark" ? "dark" : "light";
}

/** Đổi giao diện sáng hoặc tối. */
function updateTheme(value: ThemePreference) {
  if (value === "dark") {
    window.localStorage.setItem("tripshare-theme", "dark");
    document.documentElement.dataset.theme = "dark";
  } else {
    window.localStorage.removeItem("tripshare-theme");
    document.documentElement.removeAttribute("data-theme");
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

const THEME_OPTIONS: readonly ThemePreference[] = ["light", "dark"];

/** Điều khiển chọn giao diện sáng tối. */
export function ThemeControl() {
  const t = useMessages(identityMessages).controls;
  const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, () => "light");

  return (
    <div
      role="radiogroup"
      aria-label={t.appearance}
      className="inline-flex flex-wrap gap-1 rounded-control bg-surface-muted p-1"
    >
      {THEME_OPTIONS.map((value) => (
        /* Nút chọn giao diện sáng hoặc tối */
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          onClick={() => updateTheme(value)}
          className={
            theme === value
              ? "min-h-10 rounded-[0.625rem] bg-surface px-4 text-sm font-semibold text-foreground shadow-xs inset-ring inset-ring-control-selected-edge outline-none focus-visible:ring-2 focus-visible:ring-ring"
              : "min-h-10 rounded-[0.625rem] px-4 text-sm font-semibold text-secondary-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          }
        >
          {t[value]}
        </button>
      ))}
    </div>
  );
}

/** Nút đăng xuất. */
export function SignOutButton() {
  const t = useMessages(identityMessages).controls;
  const [pending, setPending] = useState(false);
  return (
    /* Nút Đăng xuất */
    <Button
      type="button"
      variant="secondary"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        writeSignedInHint(false);
        // Plan 40 K4: trips saved for offline reading leave this device with the session.
        await clearOfflineData();
        await signOut({ redirectTo: "/" });
      }}
    >
      {pending ? t.signingOut : t.signOut}
    </Button>
  );
}
