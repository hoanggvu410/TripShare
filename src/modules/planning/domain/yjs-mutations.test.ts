import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import {
  decodePlanSnapshot,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import {
  orderPlanDay,
  removePlanItem,
  setPlanItemPlace,
  updatePlanItem,
} from "@/modules/planning/domain/yjs-mutations";

const source: PlanDocumentSnapshot = {
  schemaVersion: 1,
  days: [
    {
      id: "day-1",
      dayIndex: 1,
      date: "2026-12-08",
      items: [
        { id: "a", placeId: "place-a", order: 0, startTime: "08:00", notes: "Early" },
        { id: "b", placeId: "place-b", order: 1 },
        { id: "c", placeId: "place-c", order: 2 },
      ],
    },
    {
      id: "day-2",
      dayIndex: 2,
      date: "2026-12-09",
      items: [{ id: "d", placeId: "place-d", order: 0 }],
    },
  ],
};

function documentFor(snapshot = source) {
  const document = new Y.Doc();
  Y.applyUpdate(document, encodePlanDocument(snapshot));
  return document;
}

const read = (document: Y.Doc) => decodePlanSnapshot(Y.encodeStateAsUpdate(document));

describe("setPlanItemPlace", () => {
  it("changes only the place and keeps the stop's time and note", () => {
    const document = documentFor();
    setPlanItemPlace(document, "a", "place-z");
    expect(read(document).days[0].items[0]).toMatchObject({
      id: "a",
      placeId: "place-z",
      startTime: "08:00",
      notes: "Early",
    });
    expect(() => setPlanItemPlace(document, "a", "")).toThrow();
    expect(() => setPlanItemPlace(document, "missing", "place-z")).toThrow();
  });
});

describe("updatePlanItem", () => {
  it("applies place, time, note, day and position in one transaction", () => {
    const document = documentFor();
    let transactions = 0;
    document.on("afterTransaction", () => {
      transactions += 1;
    });

    const result = updatePlanItem(document, "a", {
      placeId: "place-z",
      startTime: "19:30",
      notes: "  Sunset walk  ",
      dayId: "day-2",
      index: 0,
    });

    expect(result).toEqual({ ok: true });
    expect(transactions).toBe(1);
    const snapshot = read(document);
    expect(snapshot.days[0].items.map((item) => [item.id, item.order])).toEqual([
      ["b", 0],
      ["c", 1],
    ]);
    expect(snapshot.days[1].items.map((item) => item.id)).toEqual(["a", "d"]);
    expect(snapshot.days[1].items[0]).toMatchObject({
      placeId: "place-z",
      startTime: "19:30",
      notes: "Sunset walk",
      order: 0,
    });
  });

  it("reorders within the same day and clears time and note", () => {
    const document = documentFor();
    expect(updatePlanItem(document, "a", { startTime: null, notes: " ", index: 2 })).toEqual({
      ok: true,
    });
    const [day] = read(document).days;
    expect(day.items.map((item) => item.id)).toEqual(["b", "c", "a"]);
    expect(day.items[2]).toMatchObject({ startTime: null, notes: null, placeId: "place-a" });
  });

  it("moves to the end of another day when no position is given", () => {
    const document = documentFor();
    updatePlanItem(document, "b", { dayId: "day-2" });
    expect(read(document).days[1].items.map((item) => item.id)).toEqual(["d", "b"]);
  });

  it("leaves keys it was not given alone and writes nothing when nothing changed", () => {
    const document = documentFor();
    const before = Y.encodeStateVector(document);
    expect(updatePlanItem(document, "a", { placeId: "place-a", startTime: "08:00" })).toEqual({
      ok: true,
    });
    expect(Y.encodeStateVector(document)).toEqual(before);
    expect(read(document).days[0].items[0]).toMatchObject({ notes: "Early", startTime: "08:00" });
  });

  it("reports a stop removed by someone else and changes nothing", () => {
    const document = documentFor();
    removePlanItem(document, "a");
    const before = read(document);

    expect(updatePlanItem(document, "a", { notes: "Too late", index: 0 })).toEqual({
      ok: false,
      reason: "ITEM_NOT_FOUND",
    });
    expect(updatePlanItem(document, "b", { notes: "Lost", dayId: "day-9" })).toEqual({
      ok: false,
      reason: "DAY_NOT_FOUND",
    });
    expect(read(document)).toEqual(before);
  });

  it("rejects a time outside HH:mm and an empty place before touching the document", () => {
    const document = documentFor();
    expect(() => updatePlanItem(document, "a", { startTime: "7:30" })).toThrow();
    expect(() => updatePlanItem(document, "a", { placeId: "" })).toThrow();
    expect(read(document)).toEqual(read(documentFor()));
  });
});

describe("orderPlanDay", () => {
  it("sets the whole order of a day in one update and keeps times and notes", () => {
    const document = documentFor();
    let updates = 0;
    document.on("update", () => updates++);
    orderPlanDay(document, "day-1", ["c", "a", "b"]);
    expect(updates).toBe(1);
    const items = read(document).days[0].items;
    expect(items.map((item) => item.id)).toEqual(["c", "a", "b"]);
    expect(items[1]).toMatchObject({ startTime: "08:00", notes: "Early" });
    expect(() => orderPlanDay(document, "day-1", ["d"])).toThrow();
  });
});
