"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

import { reloadPage, writeLocaleCookie } from "@/shared/i18n/locale-cookie";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import { LOCALES, type Locale } from "@/shared/i18n/locales";
import { layoutMessages } from "@/shared/layout/messages";
import { cn } from "@/shared/utils";

export interface LocaleSelectProps {
  /** `compact`: 44 px control for the navbar of a visitor who is not signed in. */
  size?: "compact" | "field";
  className?: string;
}

/**
 * The language dropdown (native select, so every platform gives its own accessible picker).
 * Choosing a language saves the cookie and reloads the page, so the server renders the whole page
 * in that language (plan 39 J-D5). Lives in Settings on the profile page; visitors who are not
 * signed in also get it in the navbar because they have no profile page.
 */
/** Ô chọn ngôn ngữ. */
export function LocaleSelect({ size = "field", className }: LocaleSelectProps) {
  const locale = useLocale();
  const t = useMessages(layoutMessages).language;
  const [pending, setPending] = React.useState<Locale | null>(null);

  React.useEffect(() => {
    if (pending) reloadPage();
  }, [pending]);

  /** Đổi ngôn ngữ và tải lại trang. */
  const onChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const next = event.target.value as Locale;
    if (pending || next === locale) return;
    writeLocaleCookie(next);
    setPending(next);
  };

  return (
    <div className={cn("relative inline-flex", className)}>
      {/* Ô chọn ngôn ngữ */}
      <select
        aria-label={t.label}
        value={pending ?? locale}
        onChange={onChange}
        aria-busy={pending ? true : undefined}
        className={cn(
          "min-h-11 cursor-pointer appearance-none rounded-control bg-background pl-3.5 pr-9 text-sm font-semibold text-foreground shadow-[inset_0_0_0_1.5px_var(--border-strong)] outline-none transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring",
          size === "field" ? "min-w-44" : "min-w-[8.5rem]",
        )}
      >
        {LOCALES.map((option) => (
          <option key={option} value={option} lang={option}>
            {option === "en" ? t.english : t.vietnamese}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <span className="sr-only" aria-live="polite">
        {pending ? t.switchingTo[pending] : ""}
      </span>
    </div>
  );
}
