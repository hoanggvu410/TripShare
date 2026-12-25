import {
  localeFromAcceptLanguage,
  localeFromCookieHeader,
  type Locale,
} from "@/shared/i18n/locales";

/** Ngôn ngữ của người gọi API: cookie ngôn ngữ trước, rồi Accept-Language (cùng luật với proxy). */
export function requestLocale(headers: Headers): Locale {
  return (
    localeFromCookieHeader(headers.get("cookie")) ??
    localeFromAcceptLanguage(headers.get("accept-language"))
  );
}
