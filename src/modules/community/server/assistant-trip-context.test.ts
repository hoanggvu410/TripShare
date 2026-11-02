// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTripForUser, listPlaces, getMaterializedItinerary } = vi.hoisted(() => ({
  getTripForUser: vi.fn(),
  listPlaces: vi.fn(),
  getMaterializedItinerary: vi.fn(),
}));
vi.mock("@/modules/trips/server", () => ({ getTripForUser }));
vi.mock("@/modules/planning/server", () => ({ listPlaces, getMaterializedItinerary }));

import {
  ASSISTANT_TRIP_CONTEXT_MAX_CHARS,
  ASSISTANT_TRIP_MAX_DAYS,
  ASSISTANT_TRIP_MAX_ITEMS_PER_DAY,
  ASSISTANT_TRIP_MAX_PLACES,
  ASSISTANT_TRIP_NOTE_MAX,
  type AssistantTripContext,
} from "@/modules/community/domain/assistant";
import {
  loadAssistantTripContext,
  tripContextJson,
} from "@/modules/community/server/assistant-trip-context";

const TRIP = {
  id: "trip-1",
  name: "Hội An weekend",
  description: "private description",
  destination: "Hội An",
  startDate: "2026-12-01",
  endDate: "2026-12-03",
  currency: "VND",
  planMode: "EDIT",
  createdBy: "owner-1",
  currentUserRole: "MEMBER",
};

function place(index: number) {
  return {
    id: `p${index}`,
    tripId: "trip-1",
    name: `Place ${index}`,
    address: `Street ${index}`,
    category: "cafe",
    latitude: 15 + index,
    longitude: 108.33,
    addedBy: "user-secret-id",
    createdAt: "2026-11-01T00:00:00.000Z",
  };
}

function day(dayIndex: number, items: Array<Record<string, unknown>>, notes: string | null = null) {
  return { id: `d${dayIndex}`, date: `2026-12-0${dayIndex}`, dayIndex, notes, items };
}

beforeEach(() => {
  getTripForUser.mockReset().mockResolvedValue(TRIP);
  listPlaces.mockReset().mockResolvedValue([place(1), place(2)]);
  getMaterializedItinerary.mockReset().mockResolvedValue({
    tripId: "trip-1",
    planMode: "EDIT",
    days: [
      day(
        1,
        [
          { id: "i2", placeId: "p2", order: 1, startTime: "12:00", notes: "lunch" },
          { id: "i1", placeId: "p1", order: 0, startTime: "09:00", notes: null },
          { id: "gone", placeId: "p9", order: 2, startTime: null, notes: null },
          {
            id: "removed",
            placeId: "p1",
            order: 3,
            startTime: null,
            notes: null,
            removedPlace: true,
          },
        ],
        "Arrival day",
      ),
      day(2, []),
    ],
  });
});

describe("loadAssistantTripContext", () => {
  it("passes the user and trip ids to the three services, each of which checks access", async () => {
    await loadAssistantTripContext("user-1", "trip-1");
    expect(getTripForUser).toHaveBeenCalledWith("user-1", "trip-1");
    expect(listPlaces).toHaveBeenCalledWith("user-1", "trip-1");
    expect(getMaterializedItinerary).toHaveBeenCalledWith("user-1", "trip-1");
  });

  it("maps only what the assistant may read, in itinerary order", async () => {
    const context = await loadAssistantTripContext("user-1", "trip-1");

    expect(context).toEqual({
      tripId: "trip-1",
      name: "Hội An weekend",
      destination: "Hội An",
      startDate: "2026-12-01",
      endDate: "2026-12-03",
      places: [
        {
          name: "Place 1",
          address: "Street 1",
          category: "cafe",
          latitude: 16,
          longitude: 108.33,
        },
        {
          name: "Place 2",
          address: "Street 2",
          category: "cafe",
          latitude: 17,
          longitude: 108.33,
        },
      ],
      days: [
        {
          dayIndex: 1,
          date: "2026-12-01",
          notes: "Arrival day",
          items: [
            { place: "Place 1", startTime: "09:00", notes: null },
            { place: "Place 2", startTime: "12:00", notes: "lunch" },
          ],
        },
        { dayIndex: 2, date: "2026-12-02", notes: null, items: [] },
      ],
      truncated: false,
    });
    const text = JSON.stringify(context);
    for (const secret of ["user-secret-id", "private description", "owner-1", "VND"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("propagates access errors untouched", async () => {
    const forbidden = Object.assign(new Error("no"), { code: "FORBIDDEN", status: 403 });
    getTripForUser.mockRejectedValue(forbidden);
    await expect(loadAssistantTripContext("user-1", "trip-1")).rejects.toBe(forbidden);
  });

  it("shortens long notes and applies the place, day and item limits", async () => {
    const longNote = "n".repeat(ASSISTANT_TRIP_NOTE_MAX + 50);
    listPlaces.mockResolvedValue(
      Array.from({ length: ASSISTANT_TRIP_MAX_PLACES + 5 }, (_, index) => place(index)),
    );
    getMaterializedItinerary.mockResolvedValue({
      tripId: "trip-1",
      planMode: "EDIT",
      days: Array.from({ length: ASSISTANT_TRIP_MAX_DAYS + 2 }, (_, index) =>
        day(
          index + 1,
          index === 0
            ? Array.from({ length: ASSISTANT_TRIP_MAX_ITEMS_PER_DAY + 3 }, (_, item) => ({
                id: `i${item}`,
                placeId: "p0",
                order: item,
                startTime: null,
                notes: longNote,
              }))
            : [],
          longNote,
        ),
      ),
    });

    const context = await loadAssistantTripContext("user-1", "trip-1");

    expect(context.places).toHaveLength(ASSISTANT_TRIP_MAX_PLACES);
    expect(context.days).toHaveLength(ASSISTANT_TRIP_MAX_DAYS);
    expect(context.days[0].items).toHaveLength(ASSISTANT_TRIP_MAX_ITEMS_PER_DAY);
    expect(context.days[0].notes).toBe(`${"n".repeat(ASSISTANT_TRIP_NOTE_MAX)}…`);
    expect(context.days[0].items[0].notes).toBe(`${"n".repeat(ASSISTANT_TRIP_NOTE_MAX)}…`);
    expect(context.truncated).toBe(true);
  });
});

describe("tripContextJson", () => {
  const base: AssistantTripContext = {
    tripId: "trip-secret-id",
    name: "Trip",
    destination: "Hue",
    startDate: "2026-12-01",
    endDate: "2026-12-02",
    places: [{ name: "A", address: null, category: null, latitude: 1, longitude: 2 }],
    days: [
      {
        dayIndex: 1,
        date: "2026-12-01",
        notes: null,
        items: [{ place: "A", startTime: null, notes: null }],
      },
    ],
    truncated: false,
  };

  it("leaves out the trip id and coordinates and keeps small trips whole", () => {
    const parsed = JSON.parse(tripContextJson(base));
    expect(parsed).toEqual({
      name: "Trip",
      destination: "Hue",
      startDate: "2026-12-01",
      endDate: "2026-12-02",
      places: [{ name: "A", address: null, category: null }],
      days: base.days,
      truncated: false,
    });
    expect(tripContextJson(base)).not.toContain("trip-secret-id");
  });

  it("stays within the size cap and says it was cut", () => {
    const big: AssistantTripContext = {
      ...base,
      places: Array.from({ length: 80 }, (_, index) => ({
        name: `Place ${index} ${"x".repeat(100)}`,
        address: "y".repeat(100),
        category: "cafe",
        latitude: 1,
        longitude: 2,
      })),
      days: Array.from({ length: 10 }, (_, index) => ({
        dayIndex: index + 1,
        date: `2026-12-${String(index + 1).padStart(2, "0")}`,
        notes: "z".repeat(200),
        items: Array.from({ length: 15 }, (_, item) => ({
          place: `Place ${item}`,
          startTime: null,
          notes: "w".repeat(200),
        })),
      })),
    };

    const json = tripContextJson(big);

    expect(json.length).toBeLessThanOrEqual(ASSISTANT_TRIP_CONTEXT_MAX_CHARS);
    expect(JSON.parse(json).truncated).toBe(true);
    // The input is not modified.
    expect(big.days[9].items).toHaveLength(15);
  });
});
