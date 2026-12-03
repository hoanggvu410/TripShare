import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type Locale } from "@/shared/i18n/locales";

// Browser-only helpers for the language toggle (plan 39 J-D2, J-D5). Kept apart from the toggle
// so tests can replace the reload, which jsdom does not implement.

/** Saves the choice for a year: Path=/, SameSite=Lax, Secure on https, readable by the client. */
/** Ghi cookie ngôn ngữ. */
export function writeLocaleCookie(locale: Locale): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

/** J-D5: the client router cache keys pages by URL, which does not change with the locale. */
/** Tải lại trang. */
export function reloadPage(): void {
  window.location.reload();
}
