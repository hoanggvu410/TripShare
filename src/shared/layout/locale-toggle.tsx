"use client";

import * as React from "react";

import { reloadPage, writeLocaleCookie } from "@/shared/i18n/locale-cookie";
import { useLocale, useMessages } from "@/shared/i18n/locale-provider";
import { LOCALES, type Locale } from "@/shared/i18n/locales";
import { layoutMessages } from "@/shared/layout/messages";
import { cn } from "@/shared/utils";

const SHORT_LABEL: Record<Locale, string> = { en: "EN", vi: "VI" };

export interface LocaleToggleProps {
  /** `navbar`: 36 px pill beside the avatar. `sheet`: 44 px targets for the mobile menu. */
  size?: "navbar" | "sheet";
  className?: string;
}

/**
 * Plan 39 §4.3: the EN | VI ticket pill. Choosing the other language saves the cookie and reloads
 * the page (J-D5), so the server renders the whole page in that language.
 *
 * Keyboard: Tab reaches the checked option; arrow keys move focus between the two options and
 * Space or Enter switches. Arrows do not switch on their own because switching reloads the page.
 */
export function LocaleToggle({ size = "navbar", className }: LocaleToggleProps) {
  const locale = useLocale();
  const t = useMessages(layoutMessages).language;
  const [pending, setPending] = React.useState<Locale | null>(null);
  const [focused, setFocused] = React.useState<Locale>(locale);
  const refs = React.useRef<Partial<Record<Locale, HTMLButtonElement | null>>>({});

  React.useEffect(() => {
    if (pending) reloadPage();
  }, [pending]);

  const selected = pending ?? locale;

  const choose = (next: Locale) => {
    if (pending || next === locale) return;
    writeLocaleCookie(next);
    setPending(next);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: Locale) => {
    const index = LOCALES.indexOf(current);
    let target: Locale | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      target = LOCALES[(index + 1) % LOCALES.length];
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      target = LOCALES[(index - 1 + LOCALES.length) % LOCALES.length];
    } else if (event.key === "Home") {
      target = LOCALES[0];
    } else if (event.key === "End") {
      target = LOCALES[LOCALES.length - 1];
    }
    if (!target) return;
    event.preventDefault();
    setFocused(target);
    refs.current[target]?.focus();
  };

  return (
    <div className={cn("inline-flex", className)}>
      <div
        role="radiogroup"
        aria-label={t.label}
        aria-busy={pending ? true : undefined}
        className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-border-strong bg-background p-[3px]"
      >
        {LOCALES.map((option) => {
          const checked = selected === option;
          return (
            <button
              key={option}
              ref={(element) => {
                refs.current[option] = element;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={option === "en" ? t.english : t.vietnamese}
              lang={option}
              tabIndex={option === focused ? 0 : -1}
              aria-disabled={pending ? true : undefined}
              onClick={() => choose(option)}
              onKeyDown={(event) => onKeyDown(event, option)}
              onFocus={() => setFocused(option)}
              className={cn(
                "relative inline-flex items-center justify-center rounded-full font-condensed font-bold uppercase leading-none tracking-[0.08em] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none",
                size === "sheet"
                  ? "min-h-11 min-w-14 px-4 text-base"
                  : // 28 px pill inside a 36 px frame; the pseudo-element grows the tap target to 44 px.
                    "h-7 min-w-10 px-3 text-[0.9375rem] after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']",
                checked
                  ? "bg-primary-fill text-primary-foreground"
                  : "cursor-pointer text-secondary-foreground hover:bg-surface-raised hover:text-foreground",
                pending && !checked && "cursor-default opacity-60",
              )}
            >
              <span aria-hidden="true">{SHORT_LABEL[option]}</span>
            </button>
          );
        })}
      </div>
      <span className="sr-only" aria-live="polite">
        {pending ? t.switchingTo[pending] : ""}
      </span>
    </div>
  );
}
