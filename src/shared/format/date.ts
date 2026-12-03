// Shared date formatting (UI-01 D1). Output never uses numeric dd/mm or mm/dd forms.
// Calendar dates are `YYYY-MM-DD` strings and are split directly, never converted through a
// UTC-midnight `Date`, so a trip day cannot shift with the server or viewer time zone.
//
// Plan 39 §4.1: an optional `locale` (default "en", output unchanged). Vietnamese follows Intl
// `vi-VN` short dates ("10 thg 12", "10 thg 12, 2026") but is built from the parts here, like
// English, so server and browser always print the same text whatever ICU data they ship.

import type { Locale } from "@/shared/i18n/locales";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface CalendarParts {
  year: number;
  month: number;
  day: number;
}

/** Tách chuỗi ngày thành năm, tháng, ngày. */
function calendarParts(value: string): CalendarParts {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return { year, month, day };
}

/** Tên tháng. */
function monthName(month: number): string {
  return MONTHS[month - 1] ?? "";
}

/** `15 Nov` (en) or `15 thg 11` (vi). */
/** Định dạng ngày và tháng theo ngôn ngữ. */
function dayMonth({ day, month }: CalendarParts, locale: Locale): string {
  return locale === "vi" ? `${day} thg ${month}` : `${day} ${monthName(month)}`;
}

/** Appends the year: `15 Nov 2026` (en) or `15 thg 11, 2026` (vi). */
/** Ghép thêm năm vào ngày. */
function withYear(label: string, year: number, locale: Locale): string {
  return locale === "vi" ? `${label}, ${year}` : `${label} ${year}`;
}

/** `15 Nov 2026`, or `15 Nov` with `{ year: false }`. vi: `15 thg 11, 2026`, `15 thg 11`. */
/** Định dạng một ngày. */
export function formatCalendarDate(
  value: string,
  options: { year?: boolean } = {},
  locale: Locale = "en",
): string {
  const parts = calendarParts(value);
  const label = dayMonth(parts, locale);
  return options.year === false ? label : withYear(label, parts.year, locale);
}

/**
 * `12–16 Nov 2026`, `30 Oct – 2 Nov 2026`, `28 Dec 2026 – 3 Jan 2027`.
 * vi: `12–16 thg 11, 2026`, `30 thg 10 – 2 thg 11, 2026`, `28 thg 12, 2026 – 3 thg 1, 2027`.
 */
/** Định dạng khoảng ngày. */
export function formatCalendarRange(
  startDate: string,
  endDate: string,
  locale: Locale = "en",
): string {
  const start = calendarParts(startDate);
  const end = calendarParts(endDate);
  if (start.year !== end.year) {
    return `${formatCalendarDate(startDate, {}, locale)} – ${formatCalendarDate(endDate, {}, locale)}`;
  }
  if (start.month !== end.month) {
    return withYear(`${dayMonth(start, locale)} – ${dayMonth(end, locale)}`, end.year, locale);
  }
  if (start.day === end.day) return formatCalendarDate(startDate, {}, locale);
  return withYear(`${start.day}–${dayMonth(end, locale)}`, end.year, locale);
}

/** Lấy ngày và giờ của một thời điểm theo múi giờ. */
function instantParts(value: string | Date, timeZone?: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(typeof value === "string" ? new Date(value) : value);
  /** Lấy một thành phần ngày giờ. */
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

/** Calendar date (`YYYY-MM-DD`) of an instant in a time zone; the viewer's zone when omitted. */
/** Lấy ngày lịch theo múi giờ. */
export function calendarDateInZone(value: string | Date, timeZone?: string): string {
  return instantParts(value, timeZone).date;
}

export type InstantFormat = "date" | "datetime";

/**
 * `17 Oct 2026` or `17 Oct 2026, 19:15` for a timestamp, in a time zone (viewer's when omitted).
 * vi: `17 thg 10, 2026` or `19:15, 17 thg 10, 2026` (time first, as Intl `vi-VN` does).
 */
/** Định dạng một thời điểm. */
export function formatInstant(
  value: string | Date,
  format: InstantFormat = "date",
  timeZone?: string,
  locale: Locale = "en",
): string {
  const { date, time } = instantParts(value, timeZone);
  const label = formatCalendarDate(date, {}, locale);
  if (format !== "datetime") return label;
  return locale === "vi" ? `${time}, ${label}` : `${label}, ${time}`;
}
