import { afterAll, afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";

import { newDateIntent, encodeDateIntent } from "@/modules/planning/domain/date-intent";
import { transformDateRange } from "@/modules/planning/domain/date-transform";
import {
  decodePlanDocument,
  decodePlanSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import {
  applyCalendarTransformation,
  setPlanDayNotes,
} from "@/modules/planning/domain/yjs-mutations";
import { TripRole } from "@/generated/prisma/client";
import { prisma } from "@/shared/db";
import { canonicalRoomId, getRoomOrNull, liveblocksServer } from "@/modules/collaboration/server";
import { banUser } from "@/modules/identity/server";
import { syncItinerary } from "@/modules/planning/server";
import { createTrip, deleteTrip } from "@/modules/trips/server";
import { authorizeRealtime, updateTrip } from "@/test/support/composed-services";

const rooms: string[] = [];

async function fixture() {
  const owner = await prisma.user.create({
    data: {
      name: "Date owner",
      email: `date-owner-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
  const member = await prisma.user.create({
    data: {
      name: "Date member",
      email: `date-member-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
  const trip = await createTrip(owner.id, {
    name: "Date change test",
    destination: "Da Nang",
    description: null,
    startDate: "2026-06-10",
    endDate: "2026-06-12",
    currency: "VND",
  });
  await prisma.tripMember.create({
    data: { tripId: trip.id, userId: member.id, role: TripRole.MEMBER },
  });
  rooms.push(trip.id);
  await syncItinerary(trip.id, owner.id);
  return { owner, member, trip, roomId: canonicalRoomId(trip.id) };
}

async function roomSnapshot(roomId: string) {
  return decodePlanSnapshot(
    new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId)),
  );
}

async function setIntent(roomId: string, intent: ReturnType<typeof newDateIntent> | null) {
  await liveblocksServer().updateRoom(roomId, {
    metadata: { pendingDateChange: intent ? encodeDateIntent(intent) : null },
  });
}

async function applyTarget(roomId: string, targetStart: string, targetEnd: string) {
  const original = new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId));
  const document = decodePlanDocument(original);
  const snapshot = decodePlanSnapshot(original);
  const vector = Y.encodeStateVector(document);
  const target = transformDateRange(
    snapshot,
    "2026-06-10",
    "2026-06-12",
    targetStart,
    targetEnd,
  ).snapshot;
  applyCalendarTransformation(document, target);
  await liveblocksServer().sendYjsBinaryUpdate(roomId, Y.encodeStateAsUpdate(document, vector));
  return target;
}

afterEach(async () => {
  for (const tripId of rooms.splice(0)) {
    for (const roomId of [canonicalRoomId(tripId), `${canonicalRoomId(tripId)}:quarantine`]) {
      if (await getRoomOrNull(roomId)) await liveblocksServer().deleteRoom(roomId);
    }
    await prisma.itinerary.deleteMany({ where: { tripId } });
    await prisma.trip.deleteMany({ where: { id: tripId } });
  }
  await prisma.user.deleteMany({ where: { email: { startsWith: "date-owner-" } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: "date-member-" } } });
});

afterAll(async () => prisma.$disconnect());

// These suites call the live Liveblocks service, which sometimes times out in CI: one second try
// there. Locally every failure shows.
describe("M4 server-owned Trip date intent recovery", { retry: process.env.CI ? 1 : 0 }, () => {
  it("allows OWNER shift, converges SQL/Yjs, and clears intent; MEMBER cannot create it", async () => {
    const { owner, member, trip, roomId } = await fixture();
    await expect(
      updateTrip(member.id, trip.id, { startDate: "2026-06-11", endDate: "2026-06-13" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await updateTrip(owner.id, trip.id, { startDate: "2026-06-11", endDate: "2026-06-13" });
    expect((await roomSnapshot(roomId)).days.map((day) => day.date)).toEqual([
      "2026-06-11",
      "2026-06-12",
      "2026-06-13",
    ]);
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).startDate.toISOString(),
    ).toContain("2026-06-11");
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
  });

  it("moves a trip and changes its length in one request, both ways", async () => {
    const { owner, trip, roomId } = await fixture();
    const before = (await roomSnapshot(roomId)).days.map((day) => day.id);
    const longer = await updateTrip(owner.id, trip.id, {
      startDate: "2026-06-11",
      endDate: "2026-06-14",
      name: "Moved",
    });
    expect(longer).toMatchObject({
      name: "Moved",
      startDate: "2026-06-11",
      endDate: "2026-06-14",
    });
    const extended = (await roomSnapshot(roomId)).days;
    expect(extended.map((day) => day.date)).toEqual([
      "2026-06-11",
      "2026-06-12",
      "2026-06-13",
      "2026-06-14",
    ]);
    expect(extended.slice(0, 3).map((day) => day.id)).toEqual(before);
    await updateTrip(owner.id, trip.id, { startDate: "2026-07-01", endDate: "2026-07-02" });
    const shortened = (await roomSnapshot(roomId)).days;
    expect(shortened.map((day) => [day.id, day.date])).toEqual([
      [before[0], "2026-07-01"],
      [before[1], "2026-07-02"],
    ]);
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
  });

  it("clears the budget when the currency changes together with the dates", async () => {
    const { owner, trip } = await fixture();
    await prisma.trip.update({ where: { id: trip.id }, data: { budgetAmount: 500_000 } });
    await updateTrip(owner.id, trip.id, {
      startDate: "2026-06-11",
      endDate: "2026-06-13",
      currency: "USD",
    });
    expect(await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).toMatchObject({
      currency: "USD",
      budgetAmount: null,
    });
  });

  it("fails closed for a calendar edit without server intent", async () => {
    const { owner, trip, roomId } = await fixture();
    await applyTarget(roomId, "2026-06-11", "2026-06-13");
    await expect(syncItinerary(trip.id, owner.id)).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).startDate.toISOString(),
    ).toContain("2026-06-10");
  });

  it("resumes PREPARED intent before Yjs mutation and is idempotent", async () => {
    const { owner, trip, roomId } = await fixture();
    const intent = newDateIntent(
      owner.id,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
      "SHIFT",
    );
    await setIntent(roomId, intent);
    await syncItinerary(trip.id, owner.id);
    await syncItinerary(trip.id, owner.id);
    expect((await roomSnapshot(roomId)).days[0].date).toBe("2026-06-11");
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
  });

  it("repairs SQL only for an OWNER intent when Yjs was applied first", async () => {
    const { owner, trip, roomId } = await fixture();
    const intent = newDateIntent(
      owner.id,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
      "SHIFT",
    );
    await setIntent(roomId, intent);
    await applyTarget(roomId, "2026-06-11", "2026-06-13");
    await syncItinerary(trip.id, owner.id);
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).startDate.toISOString(),
    ).toContain("2026-06-11");
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
  });

  it("clears metadata if SQL and Yjs already converged", async () => {
    const { owner, trip, roomId } = await fixture();
    const intent = newDateIntent(
      owner.id,
      "2026-06-10",
      "2026-06-12",
      "2026-06-11",
      "2026-06-13",
      "SHIFT",
    );
    await setIntent(roomId, { ...intent, phase: "YJS_APPLIED" });
    const target = await applyTarget(roomId, "2026-06-11", "2026-06-13");
    await prisma.$transaction(async (transaction) => {
      await transaction.trip.update({
        where: { id: trip.id },
        data: { startDate: new Date("2026-06-11Z"), endDate: new Date("2026-06-13Z") },
      });
      await transaction.yjsDocument.update({
        where: { tripId: trip.id },
        data: {
          docState: Buffer.from(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId)),
        },
      });
    });
    await syncItinerary(trip.id, owner.id);
    expect((await roomSnapshot(roomId)).days.map((day) => day.id)).toEqual(
      target.days.map((day) => day.id),
    );
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
  });

  it("rejects forged and stale intent states", async () => {
    const { owner, trip, roomId } = await fixture();
    await liveblocksServer().updateRoom(roomId, { metadata: { pendingDateChange: "not-json" } });
    await expect(syncItinerary(trip.id, owner.id)).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
    const stale = newDateIntent(
      owner.id,
      "2026-06-01",
      "2026-06-03",
      "2026-06-11",
      "2026-06-13",
      "SHIFT",
    );
    await setIntent(roomId, stale);
    await expect(syncItinerary(trip.id, owner.id)).rejects.toMatchObject({
      code: "UNAUTHORIZED_DATE_STATE",
    });
  });

  it("extends with stable retained IDs and empty new boundary days", async () => {
    const { owner, trip, roomId } = await fixture();
    const before = await roomSnapshot(roomId);
    await updateTrip(owner.id, trip.id, { startDate: "2026-06-09" });
    const after = await roomSnapshot(roomId);
    expect(after.days.map((day) => day.date)).toEqual([
      "2026-06-09",
      "2026-06-10",
      "2026-06-11",
      "2026-06-12",
    ]);
    expect(after.days.slice(1).map((day) => day.id)).toEqual(before.days.map((day) => day.id));
    expect(after.days[0].items).toEqual([]);
    expect(
      (await prisma.trip.findUniqueOrThrow({ where: { id: trip.id } })).startDate.toISOString(),
    ).toContain("2026-06-09");
  });

  it("rejects nonempty removed days, then shrinks through the room barrier", async () => {
    const { owner, trip, roomId } = await fixture();
    const original = new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId));
    const document = decodePlanDocument(original);
    const vector = Y.encodeStateVector(document);
    setPlanDayNotes(document, (await roomSnapshot(roomId)).days[0].id, "Keep this day");
    await liveblocksServer().sendYjsBinaryUpdate(roomId, Y.encodeStateAsUpdate(document, vector));
    await expect(updateTrip(owner.id, trip.id, { startDate: "2026-06-11" })).rejects.toMatchObject({
      code: "DATE_SHRINK_CONFLICT",
    });
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
    const changed = new Uint8Array(await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId));
    const clearDocument = decodePlanDocument(changed);
    const clearVector = Y.encodeStateVector(clearDocument);
    setPlanDayNotes(clearDocument, (await roomSnapshot(roomId)).days[0].id, null);
    await liveblocksServer().sendYjsBinaryUpdate(
      roomId,
      Y.encodeStateAsUpdate(clearDocument, clearVector),
    );
    const before = await roomSnapshot(roomId);
    await updateTrip(owner.id, trip.id, { startDate: "2026-06-11" });
    const after = await roomSnapshot(roomId);
    expect(after.days.map((day) => day.id)).toEqual(before.days.slice(1).map((day) => day.id));
    expect((await liveblocksServer().getRoom(roomId)).metadata.pendingDateChange).toBeUndefined();
  });

  it("revokes a disabled member through the strict permission cutover", async () => {
    const { member, roomId } = await fixture();
    await banUser(member.id);
    const room = await liveblocksServer().getRoom(roomId);
    expect(room.usersAccesses[member.id]).toBeUndefined();
    expect(await getRoomOrNull(`${roomId}:quarantine`)).toBeNull();
    await expect(authorizeRealtime(member.id, roomId.slice(5))).rejects.toMatchObject({
      code: "ACCOUNT_DISABLED",
    });
  });

  it("leaves another environment's rooms alone when a webhook names a Trip it does not own", async () => {
    // Shared Liveblocks project (plan 25 Q4): production received CI's cutover events and its
    // quarantine recovery deleted CI's canonical room before noticing the Trip was not its own.
    const foreignTripId = `foreign-${crypto.randomUUID()}`;
    rooms.push(foreignTripId);
    const canonicalId = canonicalRoomId(foreignTripId);
    const quarantineId = `${canonicalId}:quarantine`;
    await liveblocksServer().createRoom(canonicalId, { defaultAccesses: [] });
    await liveblocksServer().createRoom(quarantineId, {
      defaultAccesses: [],
      usersAccesses: { "someone-else": ["*:write"] },
    });

    await expect(syncItinerary(foreignTripId)).rejects.toMatchObject({ code: "TRIP_NOT_FOUND" });
    expect(await getRoomOrNull(canonicalId)).not.toBeNull();
    const quarantine = await getRoomOrNull(quarantineId);
    expect(quarantine?.usersAccesses).toEqual({ "someone-else": ["*:write"] });
  });

  it("deletes the canonical Liveblocks room when its Trip is deleted", async () => {
    const { owner, trip, roomId } = await fixture();
    await deleteTrip(owner.id, trip.id);
    expect(await getRoomOrNull(roomId)).toBeNull();
    expect(await getRoomOrNull(`${roomId}:quarantine`)).toBeNull();
  });
});
