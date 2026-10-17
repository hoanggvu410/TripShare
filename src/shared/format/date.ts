// Shared date formatting (UI-01 D1). Output never uses numeric dd/mm or mm/dd forms.
// Calendar dates are `YYYY-MM-DD` strings and are split directly, never converted through a
// UTC-midnight `Date`, so a trip day cannot shift with the server or viewer time zone.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface CalendarParts {
  year: number;
  month: number;
  day: number;
}

function calendarParts(value: string): CalendarParts {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return { year, month, day };
}

function monthName(month: number): string {
  return MONTHS[month - 1] ?? "";
}

/** `15 Nov 2026`, or `15 Nov` with `{ year: false }`. */
export function formatCalendarDate(value: string, options: { year?: boolean } = {}): string {
  const { year, month, day } = calendarParts(value);
  const label = `${day} ${monthName(month)}`;
  return options.year === false ? label : `${label} ${year}`;
}

/** `12–16 Nov 2026`, `30 Oct – 2 Nov 2026`, `28 Dec 2026 – 3 Jan 2027`. */
export function formatCalendarRange(startDate: string, endDate: string): string {
  const start = calendarParts(startDate);
  const end = calendarParts(endDate);
  if (start.year !== end.year) {
    return `${formatCalendarDate(startDate)} – ${formatCalendarDate(endDate)}`;
  }
  if (start.month !== end.month) {
    return `${start.day} ${monthName(start.month)} – ${end.day} ${monthName(end.month)} ${end.year}`;
  }
  if (start.day === end.day) return formatCalendarDate(startDate);
  return `${start.day}–${end.day} ${monthName(end.month)} ${end.year}`;
}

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
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}

/** Calendar date (`YYYY-MM-DD`) of an instant in a time zone; the viewer's zone when omitted. */
export function calendarDateInZone(value: string | Date, timeZone?: string): string {
  return instantParts(value, timeZone).date;
}

export type InstantFormat = "date" | "datetime";

/** `17 Oct 2026` or `17 Oct 2026, 19:15` for a timestamp, in a time zone (viewer's when omitted). */
export function formatInstant(
  value: string | Date,
  format: InstantFormat = "date",
  timeZone?: string,
): string {
  const { date, time } = instantParts(value, timeZone);
  const label = formatCalendarDate(date);
  return format === "datetime" ? `${label}, ${time}` : label;
}
