// Plan 39 §4.1, J-D1, J-D2. Pure: no React, no server or Node imports. src/proxy.ts imports this
// file, and the proxy is bundled on its own.

export const LOCALES = ["en", "vi"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Not HttpOnly: the language toggle writes it in the browser (J-D2). */
export const LOCALE_COOKIE = "tripshare-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** BCP 47 tag for `Intl` APIs. */
export const INTL_LOCALE: Readonly<Record<Locale, string>> = { en: "en-US", vi: "vi-VN" };

/** Kiểm tra giá trị là ngôn ngữ được hỗ trợ. */
export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** A `[lang]` route param (or any string) as a Locale; anything else is the default. */
/** Đổi giá trị bất kỳ thành ngôn ngữ hợp lệ. */
export function toLocale(value: string | null | undefined): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** The first (most preferred) language decides: `vi`, `vi-VN` → vi; anything else → en. */
/** Đoán ngôn ngữ theo cài đặt trình duyệt. */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale {
  const first = header?.split(",")[0]?.split(";")[0]?.trim().toLowerCase() ?? "";
  return first === "vi" || first.startsWith("vi-") ? "vi" : DEFAULT_LOCALE;
}

/** The locale saved in a `Cookie` header or `document.cookie` string, if it is a valid one. */
/** Đọc ngôn ngữ từ chuỗi cookie. */
export function localeFromCookieHeader(
  cookieHeader: string | null | undefined,
): Locale | undefined {
  for (const pair of cookieHeader?.split(";") ?? []) {
    const separator = pair.indexOf("=");
    if (separator === -1 || pair.slice(0, separator).trim() !== LOCALE_COOKIE) continue;
    const value = pair.slice(separator + 1).trim();
    return isLocale(value) ? value : undefined;
  }
  return undefined;
}

/** J-D2: the cookie wins, then `Accept-Language`, then English. */
/** Chọn ngôn ngữ: ưu tiên cookie rồi đến trình duyệt. */
export function resolveLocale({
  cookie,
  acceptLanguage,
}: {
  cookie: string | null | undefined;
  acceptLanguage: string | null | undefined;
}): Locale {
  return isLocale(cookie) ? cookie : localeFromAcceptLanguage(acceptLanguage);
}

const LOCALE_PREFIX = /^\/(?:en|vi)(?=\/|$)/;

/**
 * `/en/trips` → `/trips`, `/vi` → `/`. During prerendering `usePathname()` returns the rewritten
 * path (`/en/...`); the address bar never shows the prefix (J-D3).
 */
/** Bỏ tiền tố /en hoặc /vi khỏi đường dẫn. */
export function stripLocalePrefix(pathname: string): string {
  return pathname.replace(LOCALE_PREFIX, "") || "/";
}
