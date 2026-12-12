// Itinerary as plain text (2026-12-13), to paste into Zalo, Messenger or notes. Uses the same
// day/stop shape as the .ics export.
import type { CalendarDay } from "@/modules/planning/domain/ics";

export interface ItineraryTextInput {
  tripName: string;
  destination: string;
  /** Absolute link back to the trip's plan page. */
  url: string;
  days: CalendarDay[];
  /** "YYYY-MM-DD" → a short date in the reader's language. */
  formatDate: (date: string) => string;
  labels: {
    day: (index: number) => string;
    dayNotes: string;
    empty: string;
    link: string;
  };
}

/** Gộp nhiều dòng thành một dòng gọn. */
function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Tạo lịch trình dạng chữ để dán vào tin nhắn. */
export function buildItineraryText(input: ItineraryTextInput): string {
  const { labels } = input;
  const lines = [`${oneLine(input.tripName)} · ${oneLine(input.destination)}`];
  const days = input.days.filter((day) => day.stops.length > 0 || day.notes?.trim());
  if (days.length === 0) lines.push("", labels.empty);
  for (const day of days) {
    lines.push("", `${labels.day(day.dayIndex)} · ${input.formatDate(day.date)}`);
    for (const stop of day.stops) {
      const place = stop.address
        ? `${oneLine(stop.name)} (${oneLine(stop.address)})`
        : oneLine(stop.name);
      lines.push(`• ${stop.startTime ? `${stop.startTime} ` : ""}${place}`);
      if (stop.notes?.trim()) lines.push(`  ${oneLine(stop.notes)}`);
    }
    if (day.notes?.trim()) lines.push(`${labels.dayNotes}: ${oneLine(day.notes)}`);
  }
  lines.push("", `${labels.link}: ${input.url}`);
  return `${lines.join("\n")}\n`;
}
