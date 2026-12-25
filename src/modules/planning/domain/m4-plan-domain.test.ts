import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import {
  decodeDateIntent,
  encodeDateIntent,
  newDateIntent,
} from "@/modules/planning/domain/date-intent";
import {
  DateShrinkConflict,
  dateChangeSteps,
  matchesAuthorizedDateTarget,
  transformDateRange,
} from "@/modules/planning/domain/date-transform";
import {
  decodePlanSnapshot,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import {
  addPlanItem,
  applyCalendarTransformation,
  movePlanItem,
  removePlanItem,
  setPlanDayNotes,
  setPlanItemNotes,
  setPlanItemStartTime,
  setPlanNotes,
  PLAN_NOTES_MAX_LENGTH,
} from "@/modules/planning/domain/yjs-mutations";

const source: PlanDocumentSnapshot = {
  schemaVersion: 1,
  days: [
    { id: "day-1", date: "2026-06-10", dayIndex: 1, notes: null, items: [] },
    { id: "day-2", date: "2026-06-11", dayIndex: 2, notes: null, items: [] },
    { id: "day-3", date: "2026-06-12", dayIndex: 3, notes: null, items: [] },
  ],
};

describe("M4 Plan date and mutation domain", () => {
  it("splits a change of dates and length into supported steps", () => {
    const from = { startDate: "2026-06-10", endDate: "2026-06-12" };
    const steps = (startDate: string, endDate: string) =>
      dateChangeSteps(from, { startDate, endDate });
    // One supported change stays one step: shift, extend, shrink, no change, wrong order.
    for (const [start, end] of [
      ["2026-06-11", "2026-06-13"],
      ["2026-06-09", "2026-06-13"],
      ["2026-06-11", "2026-06-12"],
      ["2026-06-10", "2026-06-12"],
      ["2026-06-12", "2026-06-10"],
    ])
      expect(steps(start, end)).toEqual([{ startDate: start, endDate: end }]);
    // Longer: move first, then add days at the end.
    expect(steps("2026-06-11", "2026-06-14")).toEqual([
      { startDate: "2026-06-11", endDate: "2026-06-13" },
      { startDate: "2026-06-11", endDate: "2026-06-14" },
    ]);
    // Shorter: drop the last day first, then move.
    expect(steps("2026-07-01", "2026-07-02")).toEqual([
      { startDate: "2026-06-10", endDate: "2026-06-11" },
      { startDate: "2026-07-01", endDate: "2026-07-02" },
    ]);
  });

  it("keeps retained IDs across shift, extend and shrink", () => {
    const shifted = transformDateRange(
      source,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
    );
    expect(shifted.kind).toBe("SHIFT");
    expect(shifted.snapshot.days.map((day) => day.id)).toEqual(source.days.map((day) => day.id));
    expect(
      matchesAuthorizedDateTarget(
        source,
        shifted.snapshot,
        "2026-06-10",
        "2026-06-12",
        "2026-06-11",
        "2026-06-13",
      ),
    ).toBe(true);

    const extended = transformDateRange(
      source,
      "2026-06-10",
      "2026-06-12",
      "2026-06-09",
      "2026-06-12",
    );
    expect(extended.kind).toBe("EXTEND_START");
    expect(extended.snapshot.days.slice(1).map((day) => day.id)).toEqual(
      source.days.map((day) => day.id),
    );
    expect(
      matchesAuthorizedDateTarget(
        source,
        extended.snapshot,
        "2026-06-10",
        "2026-06-12",
        "2026-06-09",
        "2026-06-12",
      ),
    ).toBe(true);

    const shrunk = transformDateRange(
      source,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-12",
    );
    expect(shrunk.kind).toBe("SHRINK");
    expect(shrunk.snapshot.days.map((day) => day.id)).toEqual(["day-2", "day-3"]);
  });

  it("rejects destructive shrink and a forged target topology", () => {
    const busy = {
      ...source,
      days: [{ ...source.days[0], notes: "Important" }, ...source.days.slice(1)],
    };
    expect(() =>
      transformDateRange(busy, "2026-06-10", "2026-06-12", "2026-06-11", "2026-06-12"),
    ).toThrow(DateShrinkConflict);
    const shifted = transformDateRange(
      source,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
    ).snapshot;
    shifted.days[0].id = "forged-day";
    expect(
      matchesAuthorizedDateTarget(
        source,
        shifted,
        "2026-06-10",
        "2026-06-12",
        "2026-06-11",
        "2026-06-13",
      ),
    ).toBe(false);
  });

  it("encodes a compact server intent within the provider metadata limit", () => {
    const intent = newDateIntent(
      "ck12345678901234567890123",
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
      "SHIFT",
    );
    const value = encodeDateIntent(intent);
    expect(value.length).toBeLessThanOrEqual(256);
    expect(decodeDateIntent(value)).toEqual(intent);
    expect(() => decodeDateIntent("not-json")).toThrow();
  });

  it("supports only item/notes/time client edits without altering calendar topology", () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, encodePlanDocument(source));
    const item = addPlanItem(doc, "day-1", "place-1", 0);
    setPlanItemNotes(doc, item, "A note");
    setPlanItemStartTime(doc, item, "09:30");
    movePlanItem(doc, item, "day-2", 0);
    setPlanDayNotes(doc, "day-2", "Day notes");
    const moved = decodePlanSnapshot(Y.encodeStateAsUpdate(doc));
    expect(moved.days.map((day) => day.date)).toEqual(source.days.map((day) => day.date));
    expect(moved.days[1].items[0]).toMatchObject({
      id: item,
      placeId: "place-1",
      notes: "A note",
      startTime: "09:30",
    });
    removePlanItem(doc, item);
    expect(decodePlanSnapshot(Y.encodeStateAsUpdate(doc)).days[1].items).toEqual([]);
  });

  it("applies server calendar changes to Yjs without replacing retained day IDs", () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, encodePlanDocument(source));
    const target = transformDateRange(
      source,
      "2026-06-10",
      "2026-06-12",
      "2026-06-09",
      "2026-06-12",
    ).snapshot;
    applyCalendarTransformation(doc, target);
    expect(decodePlanSnapshot(Y.encodeStateAsUpdate(doc)).days.map((day) => day.id)).toEqual(
      target.days.map((day) => day.id),
    );
  });

  it("stores trip notes at root, trims, caps length, clears when empty, and survives re-encoding", () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, encodePlanDocument(source));
    expect(decodePlanSnapshot(Y.encodeStateAsUpdate(doc))).not.toHaveProperty("notes");
    setPlanNotes(doc, "  - Bring cash\n- Book early  ");
    const withNotes = decodePlanSnapshot(Y.encodeStateAsUpdate(doc));
    expect(withNotes.notes).toBe("- Bring cash\n- Book early");
    // Server round trips (permission cutover, repair, date change) re-encode the snapshot.
    expect(decodePlanSnapshot(encodePlanDocument(withNotes)).notes).toBe(withNotes.notes);
    setPlanNotes(doc, "x".repeat(PLAN_NOTES_MAX_LENGTH + 50));
    expect(decodePlanSnapshot(Y.encodeStateAsUpdate(doc)).notes).toHaveLength(
      PLAN_NOTES_MAX_LENGTH,
    );
    setPlanNotes(doc, "   ");
    expect(decodePlanSnapshot(Y.encodeStateAsUpdate(doc))).not.toHaveProperty("notes");
  });

  it("keeps trip notes through shift, extend and shrink date changes", () => {
    const withNotes: PlanDocumentSnapshot = { ...source, notes: "Bring cash" };
    for (const [toStart, toEnd] of [
      ["2026-06-11", "2026-06-13"],
      ["2026-06-10", "2026-06-14"],
      ["2026-06-10", "2026-06-11"],
    ] as const) {
      const { snapshot } = transformDateRange(
        withNotes,
        "2026-06-10",
        "2026-06-12",
        toStart,
        toEnd,
      );
      expect(snapshot.notes).toBe("Bring cash");
      // A shrink recreates the room from this snapshot, so the encoded document must keep them.
      expect(decodePlanSnapshot(encodePlanDocument(snapshot)).notes).toBe("Bring cash");
    }
    expect(
      transformDateRange(source, "2026-06-10", "2026-06-12", "2026-06-11", "2026-06-13").snapshot,
    ).not.toHaveProperty("notes");
  });
});
