import { describe, expect, it } from "vitest";

import {
  spendingComposition,
  todayInHoChiMinh,
  tripCalendarState,
  tripOverviewAccess,
  tripOverviewHeroCopy,
} from "@/app/trips/[tripId]/_components/overview/trip-overview-data";

describe("Trip Overview calendar date", () => {
  it("uses the Vietnam date across the UTC boundary", () => {
    expect(todayInHoChiMinh(new Date("2026-10-11T16:59:59Z"))).toBe("2026-10-11");
    expect(todayInHoChiMinh(new Date("2026-10-11T17:00:00Z"))).toBe("2026-10-12");
  });

  it("treats both trip boundaries as ongoing", () => {
    expect(tripCalendarState("2026-10-12", "2026-10-14", "2026-10-11")).toEqual({
      status: "upcoming",
      daysUntilStart: 1,
    });
    expect(tripCalendarState("2026-10-12", "2026-10-14", "2026-10-12")).toEqual({
      status: "ongoing",
      daysUntilStart: 0,
      dayNumber: 1,
      totalDays: 3,
    });
    expect(tripCalendarState("2026-10-12", "2026-10-14", "2026-10-14")).toEqual({
      status: "ongoing",
      daysUntilStart: 0,
      dayNumber: 3,
      totalDays: 3,
    });
    expect(tripCalendarState("2026-10-12", "2026-10-14", "2026-10-15")).toEqual({
      status: "completed",
      daysUntilStart: 0,
    });
  });
});

describe("Trip Overview role affordances", () => {
  it("keeps owner management independent of Plan mode", () => {
    expect(tripOverviewAccess("OWNER", "VIEW")).toEqual({
      canManageTrip: true,
      canPublish: true,
      canWritePlan: true,
    });
  });

  it("never exposes owner actions to members", () => {
    expect(tripOverviewAccess("MEMBER", "VIEW")).toEqual({
      canManageTrip: false,
      canPublish: false,
      canWritePlan: false,
    });
    expect(tripOverviewAccess("MEMBER", "EDIT")).toEqual({
      canManageTrip: false,
      canPublish: false,
      canWritePlan: true,
    });
  });
});

describe("Trip Overview hero copy", () => {
  it("matches Upcoming, Ongoing and Completed without fake future tense", () => {
    expect(tripOverviewHeroCopy("upcoming", "Đà Nẵng").greeting).toMatch(/on the horizon/);
    expect(tripOverviewHeroCopy("ongoing", "Đà Nẵng").greeting).toMatch(/underway/);
    const completed = tripOverviewHeroCopy("completed", "Đà Nẵng");
    expect(completed.greeting).toMatch(/look back/);
    expect(completed.fallback).not.toMatch(/plan together|will/);
  });
});

describe("Trip Overview spending composition", () => {
  it("uses actual decimal minor units and groups uncategorized expenses", () => {
    expect(
      spendingComposition(
        [
          { amount: "12.10", category: "Đi lại" },
          { amount: "0.20", category: "Đi lại" },
          { amount: "7.70", category: null },
        ],
        "USD",
      ),
    ).toEqual({
      total: "20.00",
      categories: [
        { label: "Đi lại", amount: "12.30", percent: 61.5 },
        { label: "Uncategorized", amount: "7.70", percent: 38.5 },
      ],
    });
  });

  it("keeps an empty Trip empty and supports zero-decimal currencies", () => {
    expect(spendingComposition([], "VND")).toEqual({ total: "0", categories: [] });
    expect(spendingComposition([{ amount: "1200", category: "Ăn uống" }], "VND")).toEqual({
      total: "1200",
      categories: [{ label: "Ăn uống", amount: "1200", percent: 100 }],
    });
  });
});
