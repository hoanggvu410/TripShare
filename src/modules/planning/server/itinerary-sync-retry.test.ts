import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const world = vi.hoisted(() => ({
  transaction: vi.fn(),
  tripFindUnique: vi.fn(),
  getRoomOrNull: vi.fn(),
  getYjs: vi.fn(),
  roomAccesses: vi.fn(),
  requirePlanAccess: vi.fn(),
}));
const transaction = world.transaction;
vi.mock("@/shared/db", () => ({
  prisma: { $transaction: world.transaction, trip: { findUnique: world.tripFindUnique } },
}));
vi.mock("@/modules/planning/server/plan-access", () => ({
  requirePlanAccess: world.requirePlanAccess,
}));
vi.mock("@/modules/collaboration/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/collaboration/server")>()),
  getRoomOrNull: world.getRoomOrNull,
  liveblocksServer: () => ({ getYjsDocumentAsBinaryUpdate: world.getYjs }),
  roomAccesses: world.roomAccesses,
}));

import { encodePlanDocument } from "@/modules/collaboration/domain/yjs-document";
import {
  prepareRealtimeConnect,
  syncItinerary,
  syncItineraryHint,
} from "@/modules/planning/server/itinerary-sync-service";

// Transactions with an isolation level are the lock-free snapshot reads (WA-F2); every other
// $transaction is a locked one (retry policy tests, connect re-check, full sync) and takes its
// result from `locked`.
const locked: Array<unknown> = [];
function lockedResults(...results: unknown[]) {
  locked.push(...results);
}
const lockedCalls = () =>
  transaction.mock.calls.filter(([, options]) => !options?.isolationLevel).length;

beforeEach(() => {
  locked.length = 0;
  transaction.mockImplementation(async (callback, options) => {
    if (options?.isolationLevel) return callback({ trip: { findUnique: world.tripFindUnique } });
    const next = locked.shift();
    if (next instanceof Error) throw next;
    return next;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const mock of Object.values(world)) mock.mockReset();
});

describe("M4 itinerary sync retry policy", () => {
  it("retries the transaction from scratch up to four times", async () => {
    vi.useFakeTimers();
    lockedResults(new Error("temporary provider failure"), new Error("temporary SQL failure"), {
      tripId: "trip-1",
      dayCount: 2,
    });
    const result = syncItinerary("trip-1");
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual({ tripId: "trip-1", dayCount: 2 });
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it("does not retry a fail-closed calendar state", async () => {
    lockedResults(
      new AppError({ code: "UNAUTHORIZED_DATE_STATE", message: "Invalid calendar.", status: 409 }),
    );
    await expect(syncItinerary("trip-1")).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});

// A consistent world: one-day Plan on 2026-06-10, stored snapshot equal to the room's Yjs state,
// room ACL equal to the database permissions, no quarantine and no date intent.
const SNAPSHOT = {
  schemaVersion: 1 as const,
  days: [{ id: "day-1", dayIndex: 1, date: "2026-06-10", notes: null, items: [] }],
};
const CLEAN_BINARY = encodePlanDocument(SNAPSHOT);

function baseTrip() {
  return {
    startDate: new Date("2026-06-10T00:00:00.000Z"),
    endDate: new Date("2026-06-10T00:00:00.000Z"),
    yjsDocument: { docState: Buffer.from(CLEAN_BINARY) },
  };
}

function cleanRoom(overrides: Record<string, unknown> = {}) {
  return {
    defaultAccesses: [],
    usersAccesses: { "user-1": ["*:write"] },
    groupsAccesses: {},
    metadata: {},
    ...overrides,
  };
}

interface World {
  quarantine?: unknown;
  room?: unknown;
  binary?: Uint8Array | Error;
  trip?: unknown;
  permitted?: Record<string, string[]>;
}

function setWorld({
  quarantine = null,
  room = cleanRoom(),
  binary = CLEAN_BINARY,
  trip = baseTrip(),
  permitted = { "user-1": ["*:write"] },
}: World = {}) {
  world.requirePlanAccess.mockResolvedValue({ role: "OWNER", planMode: "EDIT" });
  world.tripFindUnique.mockImplementation(async (args: { select: { id?: true } }) =>
    args.select.id ? { id: "trip-1" } : trip,
  );
  world.getRoomOrNull.mockImplementation(async (roomId: string) =>
    roomId.endsWith(":quarantine") ? quarantine : room,
  );
  world.getYjs.mockImplementation(async () => {
    if (binary instanceof Error) throw binary;
    return binary;
  });
  world.roomAccesses.mockResolvedValue(permitted);
}

// Each variant is a state the full sync repairs today, so both the connect and the hint must run
// it instead of answering from the proof.
const REASONS: Array<[string, World]> = [
  ["quarantine", { quarantine: cleanRoom() }],
  ["room_missing", { room: null }],
  ["yjs_unreadable", { binary: new Error("room has no document") }],
  ["state_missing", { trip: { ...baseTrip(), yjsDocument: null } }],
  ["date_pending", { room: cleanRoom({ metadata: { pendingDateChange: "not-json" } }) }],
  ["acl", { permitted: { "user-1": ["*:write"], "user-2": ["*:read"] } }],
  ["date_mismatch", { trip: { ...baseTrip(), endDate: new Date("2026-06-11T00:00:00.000Z") } }],
  [
    "read_model_stale",
    {
      trip: {
        ...baseTrip(),
        yjsDocument: {
          docState: Buffer.from(encodePlanDocument({ ...SNAPSHOT, notes: "older state" })),
        },
      },
    },
  ],
];

describe("WA-A5 fast realtime connect policy", () => {
  it("skips the full sync when the lock-free proof finds nothing to repair", async () => {
    setWorld();
    await expect(prepareRealtimeConnect("trip-1", "user-1")).resolves.toEqual({ path: "fast" });
    expect(lockedCalls()).toBe(0);
  });

  it.each(REASONS)(
    "re-checks under the lock, then runs the full sync for %s",
    async (reason, state) => {
      setWorld(state);
      lockedResults(reason, { tripId: "trip-1", dayCount: 3 });
      await expect(prepareRealtimeConnect("trip-1", "user-1")).resolves.toEqual({
        path: "full",
        reason,
      });
      expect(lockedCalls()).toBe(2);
    },
  );

  it("trusts the locked re-check when a concurrent sync has just repaired the state", async () => {
    setWorld({ room: null });
    lockedResults(null);
    await expect(prepareRealtimeConnect("trip-1", "user-1")).resolves.toEqual({ path: "fast" });
    expect(lockedCalls()).toBe(1);
  });

  it("falls back to the full sync when the check itself fails", async () => {
    setWorld();
    world.getRoomOrNull.mockRejectedValue(new Error("temporary provider failure"));
    lockedResults({ tripId: "trip-1", dayCount: 3 });
    await expect(prepareRealtimeConnect("trip-1", "user-1")).resolves.toEqual({
      path: "full",
      reason: "check_failed",
    });
    expect(lockedCalls()).toBe(1);
  });

  it("throws access errors from the check without a sync", async () => {
    setWorld();
    world.requirePlanAccess.mockRejectedValue(
      new AppError({ code: "FORBIDDEN", message: "No access.", status: 403 }),
    );
    await expect(prepareRealtimeConnect("trip-1", "user-1")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(lockedCalls()).toBe(0);
    expect(world.getRoomOrNull).not.toHaveBeenCalled();
  });

  it("propagates a fail-closed full sync instead of issuing credentials", async () => {
    setWorld({ trip: { ...baseTrip(), endDate: new Date("2026-06-11T00:00:00.000Z") } });
    lockedResults(
      "date_mismatch",
      new AppError({ code: "UNAUTHORIZED_DATE_STATE", message: "Invalid.", status: 409 }),
    );
    await expect(prepareRealtimeConnect("trip-1", "user-1")).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(lockedCalls()).toBe(2);
  });
});

describe("WA-F2 itinerary-sync hint policy", () => {
  function hintLogs() {
    return vi
      .mocked(console.info)
      .mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
      .filter((entry) => entry.event === "realtime_hint");
  }

  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("answers a successful sync without taking the Trip lock when nothing is to persist", async () => {
    setWorld();
    await expect(syncItineraryHint("trip-1", "user-1")).resolves.toEqual({
      tripId: "trip-1",
      dayCount: 1,
    });
    expect(lockedCalls()).toBe(0);
    expect(world.requirePlanAccess).toHaveBeenCalledTimes(1);
    const [log] = hintLogs();
    expect(log).toMatchObject({ outcome: "ok", source: "hint", path: "fast" });
    expect(log.reason).toBeUndefined();
    const steps = (log.steps as Array<{ step: string }>).map((entry) => entry.step);
    expect(steps).toEqual(expect.arrayContaining(["hint.check", "db.snapshot", "lb.getYjs"]));
    expect(steps).not.toContain("db.lock");
    expect(JSON.stringify(log)).not.toMatch(/trip-1|user-1/);
  });

  it.each(REASONS)("runs the unchanged full sync for %s", async (reason, state) => {
    setWorld(state);
    lockedResults({ tripId: "trip-1", dayCount: 5 });
    await expect(syncItineraryHint("trip-1", "user-1")).resolves.toEqual({
      tripId: "trip-1",
      dayCount: 5,
    });
    expect(lockedCalls()).toBe(1);
    expect(hintLogs()[0]).toMatchObject({ outcome: "ok", path: "full", reason });
  });

  it("runs the full sync when the proof itself fails, with the retry policy intact", async () => {
    vi.useFakeTimers();
    setWorld();
    world.getRoomOrNull.mockRejectedValue(new Error("temporary provider failure"));
    lockedResults(new Error("temporary SQL failure"), { tripId: "trip-1", dayCount: 2 });
    const result = syncItineraryHint("trip-1", "user-1");
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual({ tripId: "trip-1", dayCount: 2 });
    expect(lockedCalls()).toBe(2);
    expect(hintLogs()[0]).toMatchObject({ path: "full", reason: "check_failed" });
  });

  it("rejects callers without Plan access before any provider call or lock", async () => {
    setWorld();
    world.requirePlanAccess.mockRejectedValue(
      new AppError({ code: "FORBIDDEN", message: "No access.", status: 403 }),
    );
    await expect(syncItineraryHint("trip-1", "user-2")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(world.getRoomOrNull).not.toHaveBeenCalled();
    expect(lockedCalls()).toBe(0);
    expect(hintLogs()[0]).toMatchObject({ outcome: "error", code: "FORBIDDEN" });
  });

  it("serves the webhook without a caller: no access check, no lock, no log for other databases", async () => {
    setWorld();
    await expect(syncItineraryHint("trip-1")).resolves.toEqual({ tripId: "trip-1", dayCount: 1 });
    expect(world.requirePlanAccess).not.toHaveBeenCalled();
    expect(lockedCalls()).toBe(0);
    expect(hintLogs()[0]).toMatchObject({ source: "webhook", path: "fast" });

    world.tripFindUnique.mockResolvedValue(null);
    world.getRoomOrNull.mockClear();
    await expect(syncItineraryHint("foreign-trip")).rejects.toMatchObject({
      code: "TRIP_NOT_FOUND",
    });
    expect(world.getRoomOrNull).not.toHaveBeenCalled();
    expect(hintLogs()).toHaveLength(1);
  });
});
