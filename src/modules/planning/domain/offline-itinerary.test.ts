import { describe, expect, it } from "vitest";

import {
  completeTripDays,
  offlineItineraryKey,
  parseOfflineItinerary,
} from "@/modules/planning/domain/offline-itinerary";

const valid = {
  tripId: "t1",
  name: "Hà Giang",
  destination: "Hà Giang",
  days: [
    {
      dayIndex: 1,
      date: "2026-12-20",
      notes: null,
      stops: [
        {
          name: "Cột cờ Lũng Cú",
          address: null,
          latitude: 23.36,
          longitude: 105.31,
          startTime: "08:30",
          notes: "Mang áo ấm",
        },
      ],
    },
  ],
};

describe("offline itinerary", () => {
  it("accepts a well-formed itinerary", () => {
    expect(parseOfflineItinerary(valid)).toEqual(valid);
  });

  it("drops fields it does not know", () => {
    expect(parseOfflineItinerary({ ...valid, ownerId: "secret" })).toEqual(valid);
  });

  it("rejects data that was damaged or tampered with in the browser", () => {
    expect(parseOfflineItinerary(null)).toBeNull();
    expect(parseOfflineItinerary({ ...valid, days: "x" })).toBeNull();
    expect(
      parseOfflineItinerary({ ...valid, days: [{ ...valid.days[0], date: "20/12/2026" }] }),
    ).toBeNull();
    expect(
      parseOfflineItinerary({
        ...valid,
        days: [{ ...valid.days[0], stops: [{ ...valid.days[0].stops[0], latitude: 99 }] }],
      }),
    ).toBeNull();
  });

  it("keeps bookings, and reads copies saved before bookings existed", () => {
    const booking = {
      kind: "flight",
      title: "VN 213",
      confirmationCode: "ABC123",
      startsAt: "2026-12-20T07:30",
      endsAt: null,
      address: null,
      notes: null,
    };
    expect(parseOfflineItinerary({ ...valid, bookings: [booking] })?.bookings).toEqual([booking]);
    expect(parseOfflineItinerary(valid)?.bookings).toBeUndefined();
    expect(
      parseOfflineItinerary({ ...valid, bookings: [{ ...booking, kind: "rocket" }] }),
    ).toBeNull();
  });

  it("keys a trip by its id", () => {
    expect(offlineItineraryKey("t1")).toBe("itinerary:t1");
  });

  it("fills every trip day, keeping the saved ones", () => {
    const saved = { dayIndex: 2, date: "2027-05-02", notes: "Market", stops: [] };
    expect(completeTripDays([saved], "2027-05-01", "2027-05-03")).toEqual([
      { dayIndex: 1, date: "2027-05-01", notes: null, stops: [] },
      saved,
      { dayIndex: 3, date: "2027-05-03", notes: null, stops: [] },
    ]);
  });
});
