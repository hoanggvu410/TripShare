import { describe, expect, it } from "vitest";

import {
  calendarDateInZone,
  formatCalendarDate,
  formatCalendarRange,
  formatInstant,
} from "@/shared/format/date";

describe("formatCalendarRange", () => {
  it("collapses a same-month range", () => {
    expect(formatCalendarRange("2026-11-12", "2026-11-16")).toBe("12–16 Nov 2026");
  });

  it("names both months across a month boundary", () => {
    expect(formatCalendarRange("2026-10-30", "2026-11-02")).toBe("30 Oct – 2 Nov 2026");
  });

  it("names both years across a year boundary", () => {
    expect(formatCalendarRange("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
  });

  it("shows a single-day trip once", () => {
    expect(formatCalendarRange("2026-08-10", "2026-08-10")).toBe("10 Aug 2026");
  });
});

describe("formatCalendarDate", () => {
  it("formats with and without the year", () => {
    expect(formatCalendarDate("2026-11-15")).toBe("15 Nov 2026");
    expect(formatCalendarDate("2026-11-15", { year: false })).toBe("15 Nov");
  });

  it("never shifts a calendar day through a UTC-midnight Date", () => {
    // `new Date("2026-01-01")` is UTC midnight and reads as 31 Dec in any zone west of UTC.
    expect(formatCalendarDate("2026-01-01")).toBe("1 Jan 2026");
    expect(formatCalendarDate("2026-01-01T00:00:00.000Z")).toBe("1 Jan 2026");
  });
});

describe("formatInstant", () => {
  const morningInTokyo = "2026-11-12T08:00:00+09:00"; // 2026-11-11T23:00Z

  it("formats a timestamp in the requested time zone", () => {
    expect(formatInstant(morningInTokyo, "date", "Asia/Tokyo")).toBe("12 Nov 2026");
    expect(formatInstant(morningInTokyo, "date", "Asia/Ho_Chi_Minh")).toBe("12 Nov 2026");
    expect(formatInstant(morningInTokyo, "date", "UTC")).toBe("11 Nov 2026");
  });

  it("adds a 24-hour time for datetime", () => {
    expect(formatInstant("2026-10-17T12:15:00Z", "datetime", "Asia/Ho_Chi_Minh")).toBe(
      "17 Oct 2026, 19:15",
    );
  });
});

describe("calendarDateInZone", () => {
  it("returns the calendar day of an instant in a time zone", () => {
    expect(calendarDateInZone("2026-10-16T18:30:00Z", "Asia/Ho_Chi_Minh")).toBe("2026-10-17");
    expect(calendarDateInZone("2026-10-16T18:30:00Z", "UTC")).toBe("2026-10-16");
  });
});

describe("Vietnamese (plan 39 §4.1)", () => {
  it("formats dates, ranges and instants like Intl vi-VN", () => {
    expect(formatCalendarDate("2026-12-10", {}, "vi")).toBe("10 thg 12, 2026");
    expect(formatCalendarDate("2026-12-10", { year: false }, "vi")).toBe("10 thg 12");
    expect(formatCalendarRange("2026-11-12", "2026-11-16", "vi")).toBe("12–16 thg 11, 2026");
    expect(formatInstant("2026-10-17T19:15:00Z", "datetime", "UTC", "vi")).toBe(
      "19:15, 17 thg 10, 2026",
    );
  });

  it("keeps English output when the locale is en", () => {
    expect(formatCalendarDate("2026-12-10", {}, "en")).toBe(formatCalendarDate("2026-12-10"));
  });
});
