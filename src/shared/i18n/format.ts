// Plan 39 §4.1: locale-first formatting for J2–J5. Pure; safe in Server and Client Components.
// Each helper calls the shared formatter with the locale, so en output matches the old calls.

import {
  formatCalendarDate,
  formatCalendarRange,
  formatInstant,
  type InstantFormat,
} from "@/shared/format/date";
import { plural } from "@/shared/format/plural";
import { INTL_LOCALE, type Locale } from "@/shared/i18n/locales";
import {
  formatAmount as formatAmountIn,
  formatMoney as formatMoneyIn,
} from "@/shared/money/format-money";

/** Calendar date `YYYY-MM-DD`: en `15 Nov 2026`, vi `15 thg 11, 2026`; `{ year: false }` drops it. */
/** Định dạng ngày. */
export function formatDate(locale: Locale, value: string, options: { year?: boolean } = {}) {
  return formatCalendarDate(value, options, locale);
}

/** Two calendar dates: en `12–16 Nov 2026`, vi `12–16 thg 11, 2026`. */
/** Định dạng khoảng ngày. */
export function formatDateRange(locale: Locale, startDate: string, endDate: string) {
  return formatCalendarRange(startDate, endDate, locale);
}

/** A timestamp in a time zone (viewer's when omitted): en `17 Oct 2026, 19:15`, vi `19:15, 17 thg 10, 2026`. */
/** Định dạng thời điểm. */
export function formatTimestamp(
  locale: Locale,
  value: string | Date,
  format: InstantFormat = "date",
  timeZone?: string,
) {
  return formatInstant(value, format, timeZone, locale);
}

/** Decimal string amount: en `1,234.50`, vi `1.234,50`. */
/** Định dạng số tiền. */
export function formatAmount(locale: Locale, amount: string) {
  return formatAmountIn(amount, locale);
}

/** Amount and currency: en `1,234,567 ₫`, vi `1.234.567 ₫` (non-breaking space). */
/** Định dạng số tiền kèm loại tiền. */
export function formatMoney(locale: Locale, amount: string, currency: string) {
  return formatMoneyIn(amount, currency, locale);
}

/** A plain number with the locale's grouping: en `12,345`, vi `12.345`. */
/** Định dạng số theo ngôn ngữ. */
export function formatNumber(locale: Locale, value: number) {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(value);
}

/**
 * A count with its noun. English picks singular or plural; Vietnamese nouns do not change:
 * `formatCount("vi", 3, { en: ["stop", "stops"], vi: "điểm dừng" })` is "3 điểm dừng".
 */
/** Ghép số đếm với danh từ. */
export function formatCount(
  locale: Locale,
  count: number,
  nouns: { en: readonly [one: string, other: string]; vi: string },
) {
  return locale === "vi" ? plural(count, nouns.vi, undefined, "vi") : plural(count, ...nouns.en);
}
