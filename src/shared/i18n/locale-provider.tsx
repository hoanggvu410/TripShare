"use client";

import * as React from "react";

import { DEFAULT_LOCALE, type Locale } from "@/shared/i18n/locales";
import type { Messages, Shape } from "@/shared/i18n/messages";

// Without a provider (unit tests, isolated renders) every component stays English.
const LocaleContext = React.createContext<Locale>(DEFAULT_LOCALE);

/** Set once by the root layout from the `[lang]` segment (plan 39 §4.2). */
/** Cung cấp ngôn ngữ cho các component con. */
export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: React.ReactNode;
}) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

/** The page's locale; `"en"` when no LocaleProvider is above. */
/** Hook lấy ngôn ngữ của trang. */
export function useLocale(): Locale {
  return React.useContext(LocaleContext);
}

/** The current locale's dictionary: `const t = useMessages(navMessages); t.explore`. */
/** Hook lấy bộ chữ theo ngôn ngữ. */
export function useMessages<T>(messages: Messages<T>): Shape<T> {
  return messages[useLocale()];
}
