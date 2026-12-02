import { describe, expect, it } from "vitest";

import {
  formatAmount,
  formatCount,
  formatDate,
  formatDateRange,
  formatMoney,
  formatNumber,
  formatTimestamp,
} from "@/shared/i18n/format";

const nbsp = " ";

describe("locale-aware format helpers (plan 39 §4.1)", () => {
  it("formats calendar dates", () => {
    expect(formatDate("en", "2026-12-10")).toBe("10 Dec 2026");
    expect(formatDate("vi", "2026-12-10")).toBe("10 thg 12, 2026");
    expect(formatDate("vi", "2026-12-10", { year: false })).toBe("10 thg 12");
  });

  it("matches Intl vi-VN short dates", () => {
    const intl = new Intl.DateTimeFormat("vi-VN", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    expect(formatDate("vi", "2026-12-10")).toBe(intl.format(new Date(Date.UTC(2026, 11, 10))));
    expect(formatDate("vi", "2027-01-03")).toBe(intl.format(new Date(Date.UTC(2027, 0, 3))));
  });

  it("formats ranges", () => {
    expect(formatDateRange("en", "2026-11-12", "2026-11-16")).toBe("12–16 Nov 2026");
    expect(formatDateRange("vi", "2026-11-12", "2026-11-16")).toBe("12–16 thg 11, 2026");
    expect(formatDateRange("vi", "2026-10-30", "2026-11-02")).toBe("30 thg 10 – 2 thg 11, 2026");
    expect(formatDateRange("vi", "2026-12-28", "2027-01-03")).toBe(
      "28 thg 12, 2026 – 3 thg 1, 2027",
    );
    expect(formatDateRange("vi", "2026-11-12", "2026-11-12")).toBe("12 thg 11, 2026");
  });

  it("formats timestamps", () => {
    const at = "2026-10-17T19:15:00.000Z";
    expect(formatTimestamp("en", at, "datetime", "UTC")).toBe("17 Oct 2026, 19:15");
    expect(formatTimestamp("vi", at, "datetime", "UTC")).toBe("19:15, 17 thg 10, 2026");
    expect(formatTimestamp("vi", at, "date", "UTC")).toBe("17 thg 10, 2026");
  });

  it("formats money and numbers", () => {
    expect(formatMoney("en", "1234567", "VND")).toBe(`1,234,567${nbsp}₫`);
    expect(formatMoney("vi", "1234567", "VND")).toBe(`1.234.567${nbsp}₫`);
    expect(formatMoney("vi", "-1234.50", "USD")).toBe(`-1.234,50${nbsp}USD`);
    expect(formatAmount("en", "1234.50")).toBe("1,234.50");
    expect(formatNumber("en", 12345)).toBe("12,345");
    expect(formatNumber("vi", 12345)).toBe("12.345");
  });

  it("formats counts without Vietnamese plural forms", () => {
    const nouns = { en: ["stop", "stops"], vi: "điểm dừng" } as const;
    expect(formatCount("en", 1, nouns)).toBe("1 stop");
    expect(formatCount("en", 3, nouns)).toBe("3 stops");
    expect(formatCount("vi", 1, nouns)).toBe("1 điểm dừng");
    expect(formatCount("vi", 3, nouns)).toBe("3 điểm dừng");
  });
});
