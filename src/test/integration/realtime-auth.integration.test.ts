// WA-A5: POST /realtime-auth runs the full itinerary sync only when there is something to repair.
// Uses the real Liveblocks test project (like date-change.integration.test.ts); spies on the
// shared client prove which provider calls a connect makes.
import { afterAll, afterEach, describe, expect, it, vi, type MockInstance } from "vitest";
import * as Y from "yjs";

import { TripRole, UserStatus } from "@/generated/prisma/client";
import { encodeDateIntent, newDateIntent } from "@/modules/planning/domain/date-intent";
import { transformDateRange } from "@/modules/planning/domain/date-transform";
import {
  applyCalendarTransformation,
  setPlanDayNotes,
} from "@/modules/planning/domain/yjs-mutations";
import {
  decodePlanDocument,
  decodePlanSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import { canonicalRoomId, getRoomOrNull, liveblocksServer } from "@/modules/collaboration/server";
import { syncItinerary } from "@/modules/planning/server";
import { createTrip } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { authorizeRealtime } from "@/test/support/composed-services";

const EMAIL_PREFIX = "rt-auth-";
const rooms: string[] = [];

async function user(label: string) {
  return prisma.user.create({
    data: {
      name: `Realtime ${label}`,
      email: `${EMAIL_PREFIX}${label}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
}

/** OWNER + MEMBER Trip (EDIT). `connected` runs the full sync once, as a first Plan open does. */
async function fixture({ connected = true } = {}) {
  const owner = await user("owner");
  const member = await user("member");
  const trip = await createTrip(owner.id, {
    name: "Realtime connect test",
    destination: "Hue",
    description: null,
    startDate: "2026-06-10",
    endDate: "2026-06-12",
    currency: "VND",
  });
  await prisma.tripMember.create({
    data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
  });
  rooms.push(trip.id);
  if (connected) await syncItinerary(trip.id, owner.id);
  return { owner, member, trip, roomId: canonicalRoomId(trip.id) };
}

async function roomSnapshot(roomId: string) {
  return decodePlanSnapshot(
    new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId)),
  );
}

/** Sends a Yjs update straight to the room, as a client edit does before its webhook syncs. */
async function editRoom(roomId: string, edit: (document: Y.Doc) => void) {
  const binary = new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId));
  const document = decodePlanDocument(binary);
  const vector = Y.encodeStateVector(document);
  edit(document);
  await liveblocksServer().sendYjsBinaryUpdate(roomId, Y.encodeStateAsUpdate(document, vector));
}

const PROVIDER_METHODS = [
  "createRoom",
  "updateRoom",
  "updateRoomId",
  "deleteRoom",
  "sendYjsBinaryUpdate",
  "getRoom",
  "getYjsDocumentAsBinaryUpdate",
  "identifyUser",
] as const;
type ProviderMethod = (typeof PROVIDER_METHODS)[number];
const WRITES: ProviderMethod[] = [
  "createRoom",
  "updateRoom",
  "updateRoomId",
  "deleteRoom",
  "sendYjsBinaryUpdate",
];

function spyProvider(): Record<ProviderMethod, MockInstance> {
  const client = liveblocksServer();
  return Object.fromEntries(
    PROVIDER_METHODS.map((method) => [method, vi.spyOn(client, method)]),
  ) as unknown as Record<ProviderMethod, MockInstance>;
}

function lastOrder(spy: MockInstance) {
  return Math.max(...spy.mock.invocationCallOrder);
}

/** The realtime_auth log lines written so far, parsed. */
function realtimeLogs(info: MockInstance) {
  return info.mock.calls
    .map(([line]) => {
      try {
        return JSON.parse(String(line)) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter((entry): entry is Record<string, unknown> => entry?.event === "realtime_auth");
}

function expectToken(body: unknown) {
  expect(body).toMatchObject({ token: expect.any(String) });
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const tripId of rooms.splice(0)) {
    for (const roomId of [canonicalRoomId(tripId), `${canonicalRoomId(tripId)}:quarantine`]) {
      if (await getRoomOrNull(roomId)) await liveblocksServer().deleteRoom(roomId);
    }
    await prisma.itinerary.deleteMany({ where: { tripId } });
    await prisma.trip.deleteMany({ where: { id: tripId } });
  }
  await prisma.user.deleteMany({ where: { email: { startsWith: EMAIL_PREFIX } } });
});

afterAll(async () => prisma.$disconnect());

// Live Liveblocks service, as in date-change: one second try in CI only.
describe("WA-A5 fast realtime connect", { retry: process.env.CI ? 1 : 0 }, () => {
  it("issues credentials without a sync when no date operation is pending", async () => {
    const { owner, member, trip } = await fixture();
    const before = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: trip.id } });
    const info = vi.spyOn(console, "info");
    const provider = spyProvider();

    expectToken(await authorizeRealtime(owner.id, trip.id));
    expectToken(await authorizeRealtime(member.id, trip.id));

    for (const method of WRITES) expect(provider[method], method).not.toHaveBeenCalled();
    // Per connect: quarantine + canonical room in parallel with one Yjs read, then identifyUser.
    expect(provider.getRoom).toHaveBeenCalledTimes(4);
    expect(provider.getYjsDocumentAsBinaryUpdate).toHaveBeenCalledTimes(2);
    expect(provider.identifyUser).toHaveBeenCalledTimes(2);
    const after = await prisma.yjsDocument.findUniqueOrThrow({ where: { tripId: trip.id } });
    expect(after.updatedAt).toEqual(before.updatedAt);

    const logs = realtimeLogs(info);
    expect(logs).toHaveLength(2);
    for (const log of logs) {
      expect(log).toMatchObject({ outcome: "ok", path: "fast", totalMs: expect.any(Number) });
      const steps = (log.steps as Array<{ step: string; ms: number }>).map((entry) => entry.step);
      expect(steps).toEqual(
        expect.arrayContaining([
          "db.access",
          "db.snapshot",
          "lb.getRoom.quarantine",
          "lb.getRoom.canonical",
          "lb.getYjs",
          "connect.check",
          "lb.identifyUser",
        ]),
      );
      expect(steps.some((step) => step.startsWith("sync."))).toBe(false);
      // WA-F2: the fast path takes no advisory lock.
      expect(steps).not.toContain("db.lock");
      // Metadata only: no user or Trip identifiers in the line.
      expect(JSON.stringify(log)).not.toContain(trip.id);
      expect(JSON.stringify(log)).not.toContain(owner.id);
      expect(JSON.stringify(log)).not.toContain(member.id);
    }
  });

  it("repairs a pending date intent before issuing credentials, then connects fast", async () => {
    const { owner, member, trip, roomId } = await fixture();
    const intent = newDateIntent(
      owner.id,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
      "SHIFT",
    );
    await liveblocksServer().updateRoom(roomId, {
      metadata: { pendingDateChange: encodeDateIntent(intent) },
    });
    const info = vi.spyOn(console, "info");
    const provider = spyProvider();

    expectToken(await authorizeRealtime(member.id, trip.id));

    expect((await roomSnapshot(roomId)).days.map((day) => day.date)).toEqual([
      "2026-06-11",
      "2026-06-12",
      "2026-06-13",
    ]);
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).startDate.toISOString(),
    ).toContain("2026-06-11");
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
    // The Yjs transformation and the intent clear both happened before the identity token.
    const identified = provider.identifyUser.mock.invocationCallOrder[0];
    expect(lastOrder(provider.sendYjsBinaryUpdate)).toBeLessThan(identified);
    expect(lastOrder(provider.updateRoom)).toBeLessThan(identified);
    expect(realtimeLogs(info)[0]).toMatchObject({
      outcome: "ok",
      path: "full",
      reason: "date_pending",
    });

    expectToken(await authorizeRealtime(member.id, trip.id));
    expect(realtimeLogs(info)[1]).toMatchObject({ outcome: "ok", path: "fast" });
  });

  it("rejects a forged date intent through the full sync", async () => {
    const { owner, trip, roomId } = await fixture();
    await liveblocksServer().updateRoom(roomId, { metadata: { pendingDateChange: "not-json" } });
    const provider = spyProvider();
    await expect(authorizeRealtime(owner.id, trip.id)).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(provider.identifyUser).not.toHaveBeenCalled();
  });

  it("still fails closed for a calendar edit without intent and issues no credentials", async () => {
    const { owner, trip, roomId } = await fixture();
    await editRoom(roomId, (document) => {
      const source = decodePlanSnapshot(Y.encodeStateAsUpdate(document));
      applyCalendarTransformation(
        document,
        transformDateRange(source, "2026-06-10", "2026-06-12", "2026-06-11", "2026-06-13").snapshot,
      );
    });
    const info = vi.spyOn(console, "info");
    const provider = spyProvider();
    await expect(authorizeRealtime(owner.id, trip.id)).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(provider.identifyUser).not.toHaveBeenCalled();
    expect(realtimeLogs(info)[0]).toMatchObject({
      outcome: "error",
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).startDate.toISOString(),
    ).toContain("2026-06-10");
  });

  it("creates a missing room on the first connect, then connects fast", async () => {
    const { owner, member, trip, roomId } = await fixture({ connected: false });
    expect(await getRoomOrNull(roomId)).toBeNull();
    const info = vi.spyOn(console, "info");

    expectToken(await authorizeRealtime(owner.id, trip.id));

    const room = await liveblocksServer().getRoom(roomId);
    expect(room.usersAccesses).toEqual({ [owner.id]: ["*:write"], [member.id]: ["*:write"] });
    expect(room.defaultAccesses).toEqual([]);
    expect((await roomSnapshot(roomId)).days.map((day) => day.date)).toEqual([
      "2026-06-10",
      "2026-06-11",
      "2026-06-12",
    ]);
    expect(await prisma.itinerary.count({ where: { tripId: trip.id } })).toBe(3);
    expect(realtimeLogs(info)[0]).toMatchObject({ path: "full", reason: "room_missing" });

    const provider = spyProvider();
    expectToken(await authorizeRealtime(member.id, trip.id));
    expect(realtimeLogs(info)[1]).toMatchObject({ outcome: "ok", path: "fast" });
    for (const method of WRITES) expect(provider[method], method).not.toHaveBeenCalled();
  });

  it("adds a member who joined after the room was created to the room ACL", async () => {
    const { trip, roomId } = await fixture();
    // acceptTripInvite inserts the membership without touching Liveblocks.
    const joined = await user("joined");
    await prisma.tripMember.create({
      data: { tripId: trip.id, userId: joined.id, role: TripRole.MEMBER },
    });
    const info = vi.spyOn(console, "info");

    expectToken(await authorizeRealtime(joined.id, trip.id));

    expect((await liveblocksServer().getRoom(roomId)).usersAccesses[joined.id]).toEqual([
      "*:write",
    ]);
    expect(realtimeLogs(info)[0]).toMatchObject({ path: "full", reason: "acl" });
    expectToken(await authorizeRealtime(joined.id, trip.id));
    expect(realtimeLogs(info)[1]).toMatchObject({ path: "fast" });
  });

  it("removes a stale room grant that the database no longer allows", async () => {
    const { owner, trip, roomId } = await fixture();
    await liveblocksServer().updateRoom(roomId, { usersAccesses: { stranger: ["*:write"] } });
    const info = vi.spyOn(console, "info");

    expectToken(await authorizeRealtime(owner.id, trip.id));

    expect((await liveblocksServer().getRoom(roomId)).usersAccesses.stranger).toBeUndefined();
    expect(realtimeLogs(info)[0]).toMatchObject({ path: "full", reason: "acl" });
  });

  it("materializes a Yjs edit the webhook has not synced yet", async () => {
    const { owner, trip, roomId } = await fixture();
    const dayId = (await roomSnapshot(roomId)).days[0].id;
    await editRoom(roomId, (document) => setPlanDayNotes(document, dayId, "Bring a raincoat"));
    const info = vi.spyOn(console, "info");

    expectToken(await authorizeRealtime(owner.id, trip.id));

    expect((await prisma.itinerary.findUniqueOrThrow({ where: { id: dayId } })).notes).toBe(
      "Bring a raincoat",
    );
    expect(realtimeLogs(info)[0]).toMatchObject({ path: "full", reason: "read_model_stale" });
  });

  it("recovers a room left in quarantine by an interrupted permission cutover", async () => {
    const { owner, member, trip, roomId } = await fixture();
    const before = await roomSnapshot(roomId);
    const quarantineId = `${roomId}:quarantine`;
    const room = await liveblocksServer().getRoom(roomId);
    await liveblocksServer().updateRoom(roomId, {
      defaultAccesses: [],
      usersAccesses: Object.fromEntries(Object.keys(room.usersAccesses).map((id) => [id, null])),
    });
    await liveblocksServer().updateRoomId({ currentRoomId: roomId, newRoomId: quarantineId });
    const info = vi.spyOn(console, "info");

    expectToken(await authorizeRealtime(member.id, trip.id));

    expect(await getRoomOrNull(quarantineId)).toBeNull();
    expect((await liveblocksServer().getRoom(roomId)).usersAccesses).toEqual({
      [owner.id]: ["*:write"],
      [member.id]: ["*:write"],
    });
    expect(await roomSnapshot(roomId)).toEqual(before);
    expect(realtimeLogs(info)[0]).toMatchObject({ path: "full", reason: "quarantine" });
  });

  it("rejects unknown Trips, outsiders and disabled members before any Liveblocks call", async () => {
    const { member, trip } = await fixture();
    const outsider = await user("outsider");
    await prisma.user.update({ where: { id: member.id }, data: { status: UserStatus.BANNED } });
    const provider = spyProvider();

    await expect(authorizeRealtime(outsider.id, trip.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(authorizeRealtime(member.id, trip.id)).rejects.toMatchObject({
      code: "ACCOUNT_DISABLED",
    });
    await expect(
      authorizeRealtime(outsider.id, `missing-${crypto.randomUUID()}`),
    ).rejects.toMatchObject({ code: "TRIP_NOT_FOUND" });
    for (const method of PROVIDER_METHODS) {
      expect(provider[method], method).not.toHaveBeenCalled();
    }
  });
});
