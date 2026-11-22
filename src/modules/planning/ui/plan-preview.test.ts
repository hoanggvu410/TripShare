import { describe, expect, it } from "vitest";

import { decodePlanSnapshot } from "@/modules/collaboration/domain/yjs-document";
import type { ItineraryDto } from "@/modules/planning/domain/dto";
import { buildPlanPreview } from "@/modules/planning/ui/plan-preview";
import * as Y from "yjs";

const itinerary: ItineraryDto = {
  tripId: "trip-1",
  planMode: "VIEW",
  days: [
    {
      id: "day-1",
      date: "2026-11-12",
      dayIndex: 1,
      notes: "Early start",
      items: [
        { id: "item-2", placeId: "place-2", order: 1, startTime: null, notes: null },
        { id: "item-1", placeId: "place-1", order: 0, startTime: "08:00", notes: "Tickets" },
      ],
    },
    { id: "day-2", date: "2026-11-13", dayIndex: 2, notes: null, items: [] },
  ],
};

describe("buildPlanPreview (plan 36 G3)", () => {
  it("turns the read model into a plan document with the same days and items", () => {
    const preview = buildPlanPreview(itinerary);
    expect(preview).not.toBeNull();
    const decoded = decodePlanSnapshot(Y.encodeStateAsUpdate(preview!.document));
    expect(decoded.days.map((day) => day.id)).toEqual(["day-1", "day-2"]);
    expect(decoded.days[0]!.items.map((item) => item.placeId).sort()).toEqual([
      "place-1",
      "place-2",
    ]);
    expect(preview!.snapshot.days[0]!.notes).toBe("Early start");
  });

  it("is null without a read model, without days, or for a read model that is not a valid plan", () => {
    expect(buildPlanPreview(null)).toBeNull();
    expect(buildPlanPreview({ ...itinerary, days: [] })).toBeNull();
    const duplicateDays = { ...itinerary, days: [itinerary.days[0]!, itinerary.days[0]!] };
    expect(buildPlanPreview(duplicateDays)).toBeNull();
  });
});
