import { describe, expect, it } from "vitest";

import {
  buildTripCalendar,
  calendarFileName,
  escapeIcsText,
  foldIcsLine,
  type TripCalendarInput,
} from "@/modules/planning/domain/ics";

const input: TripCalendarInput = {
  tripName: "Đà Lạt, cuối tuần",
  destination: "Đà Lạt",
  url: "https://www.tripshare.tech/trips/t1/plan",
  labels: { day: (index) => `Ngày ${index}`, noTime: "Cả ngày ·" },
  now: new Date("2026-12-13T02:00:00.000Z"),
  days: [
    {
      id: "d1",
      date: "2026-12-20",
      dayIndex: 1,
      notes: "Đi sớm",
      stops: [
        {
          id: "s2",
          name: "Chợ Đà Lạt",
          address: "Nguyễn Thị Minh Khai",
          latitude: 11.9429,
          longitude: 108.4371,
          startTime: "18:00",
          notes: null,
        },
        {
          id: "s1",
          name: "Hồ Xuân Hương",
          address: null,
          latitude: 11.9404,
          longitude: 108.4426,
          startTime: "09:30",
          notes: "Thuê xe đạp; mang áo khoác",
        },
        {
          id: "s3",
          name: "Quán cà phê",
          address: null,
          latitude: 11.94,
          longitude: 108.44,
          startTime: null,
          notes: null,
        },
      ],
    },
    { id: "d2", date: "2026-12-31", dayIndex: 2, notes: null, stops: [] },
  ],
};

/** Gộp lại các dòng đã gập để kiểm tra nội dung. */
function unfold(text: string): string[] {
  return text.replace(/\r\n /g, "").split("\r\n");
}

describe("escapeIcsText", () => {
  it("escapes backslash, semicolon, comma and newlines", () => {
    expect(escapeIcsText("a\\b;c,d\ne")).toBe("a\\\\b\\;c\\,d\\ne");
  });
});

describe("foldIcsLine", () => {
  it("keeps every physical line within 75 bytes without splitting a character", () => {
    const folded = foldIcsLine(`SUMMARY:${"Đà Lạt ".repeat(30)}`);
    for (const line of folded.split("\r\n"))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(`SUMMARY:${"Đà Lạt ".repeat(30)}`);
  });
});

describe("buildTripCalendar", () => {
  const text = buildTripCalendar(input);
  const lines = unfold(text);

  it("is a CRLF calendar with one all-day event per day and one event per timed stop", () => {
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text.replace(/\r\n/g, "")).not.toMatch(/\n/);
    expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(4);
    expect(lines).toContain("X-WR-CALNAME:Đà Lạt\\, cuối tuần");
    expect(lines).toContain("DTSTAMP:20261213T020000Z");
  });

  it("lists the day with its stops in order, the untimed stop marked", () => {
    expect(lines).toContain("UID:day-d1@tripshare.tech");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261220");
    expect(lines).toContain("DTEND;VALUE=DATE:20261221");
    expect(lines).toContain("SUMMARY:Ngày 1 · Đà Lạt\\, cuối tuần");
    expect(lines).toContain(
      "DESCRIPTION:Đi sớm\\n18:00 Chợ Đà Lạt\\n09:30 Hồ Xuân Hương\\nCả ngày · Quán cà phê\\nhttps://www.tripshare.tech/trips/t1/plan",
    );
    // The year-end day ends on 1 January.
    expect(lines).toContain("DTEND;VALUE=DATE:20270101");
  });

  it("times stops in floating local time until the next stop, else one hour", () => {
    const first = lines.indexOf("UID:stop-s1@tripshare.tech");
    expect(lines.slice(first, first + 9)).toEqual([
      "UID:stop-s1@tripshare.tech",
      "DTSTAMP:20261213T020000Z",
      "DTSTART:20261220T093000",
      "DTEND:20261220T180000",
      "SUMMARY:Hồ Xuân Hương",
      "DESCRIPTION:Thuê xe đạp\\; mang áo khoác",
      "LOCATION:Hồ Xuân Hương",
      "GEO:11.940400;108.442600",
      "URL:https://www.tripshare.tech/trips/t1/plan",
    ]);
    expect(lines).toContain("DTEND:20261220T190000");
    expect(lines).toContain("LOCATION:Chợ Đà Lạt\\, Nguyễn Thị Minh Khai");
    expect(lines).not.toContain("UID:stop-s3@tripshare.tech");
  });
});

describe("calendarFileName", () => {
  it("is ASCII and never empty", () => {
    expect(calendarFileName("Đà Lạt, cuối tuần!")).toBe("da-lat-cuoi-tuan.ics");
    expect(calendarFileName("東京")).toBe("trip.ics");
  });
});
