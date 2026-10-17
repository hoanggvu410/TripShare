import { describe, expect, it } from "vitest";

import { isItineraryDateInRange } from "@/modules/planning/domain/itinerary";
import {
  canCreateComment,
  canDeleteComment,
  canWritePlan,
} from "@/modules/planning/domain/permissions";
import {
  createCommentSchema,
  createPlaceSchema,
  updatePlaceSchema,
} from "@/modules/planning/domain/validation";
import {
  createEmptyPlanDocument,
  decodePlanSnapshot,
  encodePlanDocument,
  PLAN_SCHEMA_VERSION,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import { parseCalendarDate } from "@/shared/calendar/calendar-date";

describe("M3 Plan domain", () => {
  it("validates Place coordinates, finite values, and required names", () => {
    const base = { name: "Beach", latitude: 16, longitude: 108 };
    expect(createPlaceSchema.parse({ ...base, name: " Beach " }).name).toBe("Beach");
    expect(createPlaceSchema.safeParse({ ...base, name: " " }).success).toBe(false);
    expect(createPlaceSchema.safeParse({ ...base, latitude: -90 }).success).toBe(true);
    expect(createPlaceSchema.safeParse({ ...base, latitude: 90 }).success).toBe(true);
    expect(createPlaceSchema.safeParse({ ...base, latitude: 90.01 }).success).toBe(false);
    expect(createPlaceSchema.safeParse({ ...base, longitude: -180 }).success).toBe(true);
    expect(createPlaceSchema.safeParse({ ...base, longitude: 180 }).success).toBe(true);
    expect(
      createPlaceSchema.safeParse({ ...base, longitude: Number.POSITIVE_INFINITY }).success,
    ).toBe(false);
    expect(createPlaceSchema.safeParse({ ...base, latitude: Number.NaN }).success).toBe(false);
  });

  it("enforces Place PATCH omission/null semantics", () => {
    expect(updatePlaceSchema.safeParse({}).success).toBe(false);
    expect(updatePlaceSchema.safeParse({ tripId: "other" }).success).toBe(false);
    expect(updatePlaceSchema.parse({ address: null })).toEqual({ address: null });
    expect(updatePlaceSchema.parse({ category: "   " })).toEqual({ category: null });
    expect(updatePlaceSchema.safeParse({ name: null }).success).toBe(false);
  });

  it("validates optional Comment ratings as integers from one through five", () => {
    expect(createCommentSchema.parse({ content: " Great ", rating: 5 })).toEqual({
      content: "Great",
      rating: 5,
    });
    expect(createCommentSchema.parse({ content: "Great" }).rating).toBeUndefined();
    expect(createCommentSchema.safeParse({ content: "Great", rating: null }).success).toBe(false);
    expect(createCommentSchema.safeParse({ content: "Great", rating: 0 }).success).toBe(false);
    expect(createCommentSchema.safeParse({ content: "Great", rating: 2.5 }).success).toBe(false);
    expect(createCommentSchema.safeParse({ content: " ", rating: 4 }).success).toBe(false);
  });

  it("enforces the Plan and Comment permission truth table", () => {
    expect(canWritePlan("OWNER", "VIEW")).toBe(true);
    expect(canWritePlan("MEMBER", "EDIT")).toBe(true);
    expect(canWritePlan("MEMBER", "VIEW")).toBe(false);
    expect(canCreateComment("MEMBER")).toBe(true);
    expect(canDeleteComment("member", "member")).toBe(true);
    expect(canDeleteComment("owner", "member")).toBe(false);
  });

  it("round-trips empty and populated canonical Yjs snapshots with stable identities", () => {
    expect(decodePlanSnapshot(createEmptyPlanDocument())).toEqual({
      schemaVersion: PLAN_SCHEMA_VERSION,
      days: [],
    });
    const snapshot: PlanDocumentSnapshot = {
      schemaVersion: PLAN_SCHEMA_VERSION,
      days: [
        {
          id: "day-1",
          dayIndex: 1,
          date: "2026-06-10",
          notes: "Arrival",
          items: [
            { id: "item-a", placeId: "place-1", order: 0, startTime: "09:30", notes: null },
            { id: "item-b", placeId: "place-1", order: 1, startTime: null, notes: "Return" },
          ],
        },
      ],
    };
    expect(decodePlanSnapshot(encodePlanDocument(snapshot))).toEqual(snapshot);
    expect(() =>
      encodePlanDocument({
        schemaVersion: PLAN_SCHEMA_VERSION,
        days: [{ ...snapshot.days[0], items: [{ ...snapshot.days[0].items[0], order: 1 }] }],
      }),
    ).toThrow("zero-based");
  });

  it("keeps itinerary calendar dates inside the Trip date range without timezone shifts", () => {
    const start = parseCalendarDate("2026-06-10");
    const end = parseCalendarDate("2026-06-13");
    expect(isItineraryDateInRange(parseCalendarDate("2026-06-10"), start, end)).toBe(true);
    expect(isItineraryDateInRange(parseCalendarDate("2026-06-13"), start, end)).toBe(true);
    expect(isItineraryDateInRange(parseCalendarDate("2026-06-14"), start, end)).toBe(false);
  });
});
