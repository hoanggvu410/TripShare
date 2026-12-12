// iCalendar (RFC 5545) export of a trip itinerary, for Google Calendar, Apple Calendar and Outlook.
// Times are "floating" (no time zone): 09:30 on the plan reads 09:30 wherever the traveler is,
// which is how itineraries are written. Stops without a time are listed on the day's all-day event.

export interface CalendarStop {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  /** "HH:MM" or null. */
  startTime: string | null;
  notes: string | null;
}

export interface CalendarDay {
  id: string;
  /** "YYYY-MM-DD". */
  date: string;
  dayIndex: number;
  notes: string | null;
  stops: CalendarStop[];
}

export interface TripCalendarInput {
  tripName: string;
  destination: string;
  /** Absolute link back to the trip's plan page. */
  url: string;
  days: CalendarDay[];
  labels: { day: (index: number) => string; noTime: string };
  /** DTSTAMP; injected so the output is deterministic in tests. */
  now: Date;
}

/** A timed stop lasts until the next timed stop of the same day, else this long. */
const DEFAULT_STOP_MINUTES = 60;
const ICS_HOST = "tripshare.tech";

/** Thoát ký tự đặc biệt trong giá trị TEXT của iCalendar. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Gập một dòng dài thành các dòng ≤ 75 byte UTF-8, dòng tiếp theo bắt đầu bằng một dấu cách. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // The first line holds 75 bytes; continuation lines hold 74 after their leading space.
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** Đổi "YYYY-MM-DD" thành "YYYYMMDD". */
function icsDate(date: string): string {
  return date.replace(/-/g, "");
}

/** Cộng một ngày vào "YYYY-MM-DD" (DTEND của sự kiện cả ngày là ngày hôm sau). */
function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** Đổi ngày + "HH:MM" (+ số phút) thành thời gian không múi giờ "YYYYMMDDTHHMMSS". */
function icsLocalTime(date: string, time: string, addMinutes = 0): string {
  const [hours, minutes] = time.split(":").map(Number);
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCMinutes(hours * 60 + minutes + addMinutes);
  const iso = value.toISOString();
  return `${iso.slice(0, 10).replace(/-/g, "")}T${iso.slice(11, 19).replace(/:/g, "")}`;
}

/** Đổi Date thành dạng UTC "YYYYMMDDTHHMMSSZ". */
function icsUtc(value: Date): string {
  return value
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/** Số phút từ "HH:MM". */
function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Địa điểm hiển thị: tên, kèm địa chỉ nếu có. */
function locationOf(stop: CalendarStop): string {
  return stop.address ? `${stop.name}, ${stop.address}` : stop.name;
}

/** Tạo nội dung file .ics cho cả lịch trình của chuyến đi. */
export function buildTripCalendar(input: TripCalendarInput): string {
  const stamp = icsUtc(input.now);
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TripShare//Itinerary//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(input.tripName)}`,
  ];

  for (const day of input.days) {
    const title = `${input.labels.day(day.dayIndex)} · ${input.tripName}`;
    const untimed = day.stops.filter((stop) => !stop.startTime);
    const summaryLines = [
      ...(day.notes ? [day.notes] : []),
      ...day.stops.map((stop) => `${stop.startTime ?? input.labels.noTime} ${stop.name}`.trim()),
      input.url,
    ];
    lines.push(
      "BEGIN:VEVENT",
      `UID:day-${day.id}@${ICS_HOST}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(day.date)}`,
      `DTEND;VALUE=DATE:${icsDate(nextDate(day.date))}`,
      `SUMMARY:${escapeIcsText(title)}`,
      `DESCRIPTION:${escapeIcsText(summaryLines.join("\n"))}`,
      `LOCATION:${escapeIcsText(untimed[0] ? locationOf(untimed[0]) : input.destination)}`,
      "TRANSP:TRANSPARENT",
      `URL:${input.url}`,
      "END:VEVENT",
    );

    const timed = day.stops
      .filter((stop): stop is CalendarStop & { startTime: string } => Boolean(stop.startTime))
      .sort((a, b) => minutesOf(a.startTime) - minutesOf(b.startTime));
    timed.forEach((stop, index) => {
      const next = timed[index + 1];
      const gap = next ? minutesOf(next.startTime) - minutesOf(stop.startTime) : 0;
      const duration = gap > 0 ? gap : DEFAULT_STOP_MINUTES;
      lines.push(
        "BEGIN:VEVENT",
        `UID:stop-${stop.id}@${ICS_HOST}`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${icsLocalTime(day.date, stop.startTime)}`,
        `DTEND:${icsLocalTime(day.date, stop.startTime, duration)}`,
        `SUMMARY:${escapeIcsText(stop.name)}`,
        ...(stop.notes ? [`DESCRIPTION:${escapeIcsText(stop.notes)}`] : []),
        `LOCATION:${escapeIcsText(locationOf(stop))}`,
        `GEO:${stop.latitude.toFixed(6)};${stop.longitude.toFixed(6)}`,
        `URL:${input.url}`,
        "END:VEVENT",
      );
    });
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}

/** Tên file an toàn cho header Content-Disposition (ASCII, không dấu). */
export function calendarFileName(tripName: string): string {
  const base = tripName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .replace(/[^0-9A-Za-z]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60);
  return `${base || "trip"}.ics`;
}
