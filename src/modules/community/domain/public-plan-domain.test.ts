import { describe, expect, it } from "vitest";

import type { PlanDocumentSnapshot } from "@/modules/collaboration/domain/yjs-document";
import { decodePublicPlanCursor, encodePublicPlanCursor } from "@/modules/community/domain/cursor";
import { projectPublicPlanSnapshot } from "@/modules/community/domain/projector";
import {
  clonePublicPlanSchema,
  publicPlanSnapshotV1Schema,
  publicPlanListQuerySchema,
  publishPlanSchema,
} from "@/modules/community/domain/validation";

const plan: PlanDocumentSnapshot = {
  schemaVersion: 1,
  days: [
    {
      id: "private-day-1",
      dayIndex: 1,
      date: "2026-06-10",
      notes: "Start in the center",
      items: [
        {
          id: "private-item-1",
          placeId: "private-place-b",
          order: 0,
          startTime: "08:30",
          notes: "Breakfast",
        },
        {
          id: "private-item-2",
          placeId: "private-place-a",
          order: 1,
          startTime: null,
          notes: null,
        },
      ],
    },
    {
      id: "private-day-2",
      dayIndex: 2,
      date: "2026-06-11",
      notes: null,
      items: [
        {
          id: "private-item-3",
          placeId: "private-place-b",
          order: 0,
          startTime: "19:00",
          notes: null,
        },
      ],
    },
  ],
};

const places = [
  {
    id: "private-place-a",
    tripId: "trip-1",
    name: "Beach",
    address: null,
    latitude: 16.05,
    longitude: 108.24,
    category: "Nature",
    archivedAt: null,
    addedBy: "private-user-id",
  },
  {
    id: "private-place-b",
    tripId: "trip-1",
    name: "Market",
    address: "City center",
    latitude: 16.06,
    longitude: 108.22,
    category: null,
    archivedAt: null,
    addedBy: "private-user-id",
  },
  {
    id: "unreferenced-place",
    tripId: "trip-1",
    name: "Not public",
    address: null,
    latitude: 1,
    longitude: 1,
    category: null,
    archivedAt: null,
    addedBy: "private-user-id",
  },
];

describe("M6 PublicPlan domain", () => {
  it("strictly validates and normalizes owner-authored public metadata", () => {
    expect(
      publishPlanSchema.parse({
        title: "  Da Nang highlights  ",
        destination: "  Da Nang ",
        description: "   ",
      }),
    ).toEqual({
      title: "Da Nang highlights",
      destination: "Da Nang",
      description: null,
      // Wave I (I-D3): a body without the key publishes spend.
      showSpend: true,
    });
    expect(() => publishPlanSchema.parse({ title: " ", destination: "Da Nang" })).toThrow();
    expect(() =>
      publishPlanSchema.parse({ title: "Valid", destination: "Da Nang", snapshot: {} }),
    ).toThrow();
  });

  it("projects a deterministic deny-by-default snapshot with first-reference keys", () => {
    const first = projectPublicPlanSnapshot("trip-1", plan, places);
    const second = projectPublicPlanSnapshot("trip-1", plan, [...places].reverse());
    expect(second).toEqual(first);
    expect(first).toEqual({
      schemaVersion: 1,
      places: [
        {
          key: "place_1",
          name: "Market",
          address: "City center",
          latitude: 16.06,
          longitude: 108.22,
          category: null,
        },
        {
          key: "place_2",
          name: "Beach",
          address: null,
          latitude: 16.05,
          longitude: 108.24,
          category: "Nature",
        },
      ],
      days: [
        {
          dayIndex: 1,
          notes: "Start in the center",
          items: [
            { placeKey: "place_1", order: 0, startTime: "08:30", notes: "Breakfast" },
            { placeKey: "place_2", order: 1, startTime: null, notes: null },
          ],
        },
        {
          dayIndex: 2,
          notes: null,
          items: [{ placeKey: "place_1", order: 0, startTime: "19:00", notes: null }],
        },
      ],
    });
    const encoded = JSON.stringify(first);
    for (const privateValue of [
      "private-day",
      "private-item",
      "private-place",
      "private-user-id",
      "2026-06-10",
      "unreferenced-place",
    ]) {
      expect(encoded).not.toContain(privateValue);
    }
  });

  it("fails closed for missing, cross-Trip, archived, malformed, or empty sources", () => {
    const expected = { code: "INVALID_PUBLICATION_SNAPSHOT", status: 409 };
    expect(() => projectPublicPlanSnapshot("trip-1", plan, places.slice(0, 1))).toThrowError(
      expect.objectContaining(expected),
    );
    expect(() =>
      projectPublicPlanSnapshot("trip-1", plan, [
        places[0],
        { ...places[1], tripId: "other-trip" },
      ]),
    ).toThrowError(expect.objectContaining(expected));
    expect(() =>
      projectPublicPlanSnapshot("trip-1", plan, [
        places[0],
        { ...places[1], archivedAt: new Date() },
      ]),
    ).toThrowError(expect.objectContaining(expected));
    expect(() =>
      projectPublicPlanSnapshot(
        "trip-1",
        { ...plan, days: [{ ...plan.days[0], dayIndex: 2 }] },
        places,
      ),
    ).toThrowError(expect.objectContaining(expected));
    expect(() =>
      projectPublicPlanSnapshot(
        "trip-1",
        {
          ...plan,
          days: [
            {
              ...plan.days[0],
              items: [{ ...plan.days[0].items[0], startTime: "2026-06-10T08:30:00Z" }],
            },
          ],
        },
        places,
      ),
    ).toThrowError(expect.objectContaining(expected));
    expect(() =>
      projectPublicPlanSnapshot("trip-1", { schemaVersion: 1, days: [] }, places),
    ).toThrowError(expect.objectContaining(expected));
  });
});

describe("M7 PublicPlan public-read domain", () => {
  it("normalizes list queries and enforces positive integer filters and limits", () => {
    expect(publicPlanListQuerySchema.parse({ q: "  lantern  ", destination: " Da Nang " })).toEqual(
      { q: "lantern", destination: "Da Nang", limit: 20, sort: "newest" },
    );
    expect(publicPlanListQuerySchema.parse({ q: "   ", destination: " " })).toEqual({
      limit: 20,
      sort: "newest",
    });
    expect(publicPlanListQuerySchema.parse({ durationDays: "3", limit: "50" })).toEqual({
      durationDays: 3,
      limit: 50,
      sort: "newest",
    });

    for (const input of [
      { durationDays: "0" },
      { durationDays: "1.5" },
      { durationDays: "-1" },
      { limit: "0" },
      { limit: "51" },
      { limit: "1.5" },
    ]) {
      expect(() => publicPlanListQuerySchema.parse(input)).toThrow();
    }
  });

  it("round-trips a versioned opaque cursor", () => {
    const publishedAt = new Date("2026-10-06T01:02:03.004Z");
    const encoded = encodePublicPlanCursor({ publishedAt, id: "plan_123" });
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodePublicPlanCursor(encoded)).toEqual({ publishedAt, id: "plan_123" });
  });

  it("rejects malformed, non-canonical, or contract-mismatched cursors", () => {
    const cursors = [
      "",
      "not+base64url",
      Buffer.from("not json").toString("base64url"),
      Buffer.from(
        JSON.stringify({ v: 2, publishedAt: "2026-10-06T01:02:03.004Z", id: "x" }),
      ).toString("base64url"),
      Buffer.from(
        JSON.stringify({
          v: 1,
          publishedAt: "2026-10-06T01:02:03Z",
          id: "x",
          extra: true,
        }),
      ).toString("base64url"),
      Buffer.from(
        JSON.stringify({ v: 1, publishedAt: "2026-10-06T01:02:03.004Z", id: "" }),
      ).toString("base64url"),
    ];

    for (const cursor of cursors) {
      expect(() => decodePublicPlanCursor(cursor)).toThrowError(
        expect.objectContaining({ code: "INVALID_CURSOR", status: 400 }),
      );
    }
  });
});

describe("M8 PublicPlan clone domain", () => {
  it("strictly validates clone input and applies its frozen defaults", () => {
    expect(clonePublicPlanSchema.parse({ startDate: "2027-02-28" })).toEqual({
      startDate: "2027-02-28",
      currency: "VND",
    });
    expect(
      clonePublicPlanSchema.parse({
        startDate: "2028-02-29",
        name: "  My public-plan clone  ",
        currency: " usd ",
      }),
    ).toEqual({
      startDate: "2028-02-29",
      name: "My public-plan clone",
      currency: "USD",
    });
  });

  it("rejects malformed dates, blank names, unsupported currencies, and extra fields", () => {
    for (const input of [
      {},
      { startDate: "2027-02-29" },
      { startDate: "2027-01-01T00:00:00Z" },
      { startDate: "2027-01-01", name: "  " },
      { startDate: "2027-01-01", currency: "ZZZ" },
      { startDate: "2027-01-01", destination: "Private override" },
    ]) {
      expect(() => clonePublicPlanSchema.parse(input)).toThrow();
    }
  });

  it("publishes trip notes only when present and still accepts snapshots without notes", () => {
    const without = projectPublicPlanSnapshot("trip-1", plan, places);
    expect(without).not.toHaveProperty("notes");
    const withNotes = projectPublicPlanSnapshot(
      "trip-1",
      { ...plan, notes: "  Bring cash  " },
      places,
    );
    expect(withNotes.notes).toBe("Bring cash");
    expect(
      projectPublicPlanSnapshot("trip-1", { ...plan, notes: "   " }, places),
    ).not.toHaveProperty("notes");
    expect(publicPlanSnapshotV1Schema.safeParse(without).success).toBe(true);
    expect(publicPlanSnapshotV1Schema.safeParse({ ...without, notes: "" }).success).toBe(false);
    expect(
      publicPlanSnapshotV1Schema.safeParse({ ...without, notes: "x".repeat(4001) }).success,
    ).toBe(false);
  });
});
