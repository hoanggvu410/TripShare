import "server-only";

import { randomUUID } from "node:crypto";

import type { RoomAccesses } from "@liveblocks/node";
import * as Y from "yjs";

import { PlanMode, Prisma, TripRole, UserStatus } from "@/generated/prisma/client";
import {
  decodePlanSnapshot,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import { AppError } from "@/shared/http/errors";
import {
  canonicalRoomId,
  getRoomOrNull,
  liveblocksServer,
  quarantineRoomId,
} from "@/modules/collaboration/server/liveblocks";

function calendarDays(startDate: Date, endDate: Date): PlanDocumentSnapshot {
  const days: PlanDocumentSnapshot["days"] = [];
  for (let time = startDate.getTime(); time <= endDate.getTime(); time += 86_400_000) {
    days.push({
      id: randomUUID(),
      dayIndex: days.length + 1,
      date: serializeCalendarDate(new Date(time)),
      notes: null,
      items: [],
    });
  }
  return { schemaVersion: 1, days };
}

export async function roomAccesses(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<RoomAccesses> {
  const trip = await transaction.trip.findUnique({
    where: { id: tripId },
    select: {
      planMode: true,
      members: {
        where: { user: { status: UserStatus.ACTIVE } },
        select: { userId: true, role: true },
      },
    },
  });
  if (!trip) {
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  }
  return Object.fromEntries(
    trip.members.map(({ userId, role }) => [
      userId,
      role === TripRole.OWNER || trip.planMode === PlanMode.EDIT ? ["*:write"] : ["*:read"],
    ]),
  ) as RoomAccesses;
}

async function applyRoomAccesses(roomId: string, permitted: RoomAccesses): Promise<void> {
  const client = liveblocksServer();
  const room = await client.getRoom(roomId);
  const usersAccesses = Object.fromEntries(
    Object.keys(room.usersAccesses).map((userId) => [userId, null]),
  );
  const groupsAccesses = Object.fromEntries(
    Object.keys(room.groupsAccesses).map((groupId) => [groupId, null]),
  );
  await client.updateRoom(roomId, {
    defaultAccesses: [],
    usersAccesses: { ...usersAccesses, ...permitted },
    groupsAccesses,
  });
}

export async function fetchRoomSnapshot(roomId: string): Promise<PlanDocumentSnapshot> {
  const binary = await liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId);
  return decodePlanSnapshot(new Uint8Array(binary));
}

async function recoverQuarantine(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<void> {
  const client = liveblocksServer();
  const canonicalId = canonicalRoomId(tripId);
  const quarantineId = quarantineRoomId(tripId);
  const quarantine = await getRoomOrNull(quarantineId);
  if (!quarantine) return;

  // Read accesses first: it throws TRIP_NOT_FOUND when this database does not own the Trip, so a
  // shared Liveblocks project never loses another environment's room to this recovery.
  const permitted = await roomAccesses(transaction, tripId);
  const snapshot = await fetchRoomSnapshot(quarantineId);
  const existing = await getRoomOrNull(canonicalId);
  if (existing) {
    // A failed recreation may have left an incomplete canonical room. The
    // access-cleared quarantine remains the recovery source.
    await client.deleteRoom(canonicalId);
  }
  await client.createRoom(
    canonicalId,
    {
      defaultAccesses: [],
      usersAccesses: permitted,
      metadata: quarantine.metadata,
    },
    { idempotent: true },
  );
  await client.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(snapshot));
  await applyRoomAccesses(canonicalId, permitted);
  if (JSON.stringify(await fetchRoomSnapshot(canonicalId)) !== JSON.stringify(snapshot)) {
    throw new AppError({
      code: "REALTIME_CUTOVER_IN_PROGRESS",
      message: "Realtime room recovery is still in progress.",
      status: 503,
    });
  }
  await client.deleteRoom(quarantineId);
}

export async function ensureRoomUnderLock(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<PlanDocumentSnapshot> {
  const client = liveblocksServer();
  const roomId = canonicalRoomId(tripId);
  await recoverQuarantine(transaction, tripId);
  const existing = await getRoomOrNull(roomId);
  if (existing) {
    let snapshot: PlanDocumentSnapshot | undefined;
    try {
      snapshot = await fetchRoomSnapshot(roomId);
    } catch {
      const binary = await client.getYjsDocumentAsBinaryUpdate(roomId);
      const document = new Y.Doc();
      Y.applyUpdate(document, new Uint8Array(binary));
      if ([...document.getMap("root").keys()].length > 0) {
        throw new AppError({
          code: "INVALID_CANONICAL_PLAN",
          message: "The realtime plan document is invalid.",
          status: 503,
        });
      }
    }
    if (snapshot) {
      await applyRoomAccesses(roomId, await roomAccesses(transaction, tripId));
      return snapshot;
    }
  }

  const trip = await transaction.trip.findUnique({
    where: { id: tripId },
    select: { startDate: true, endDate: true, yjsDocument: { select: { docState: true } } },
  });
  if (!trip?.yjsDocument) {
    throw new AppError({
      code: "REALTIME_STATE_MISSING",
      message: "Trip plan document is missing.",
      status: 503,
    });
  }
  const stored = decodePlanSnapshot(new Uint8Array(trip.yjsDocument.docState));
  const initial = stored.days.length
    ? stored
    : {
        ...calendarDays(trip.startDate, trip.endDate),
        ...(stored.notes ? { notes: stored.notes } : {}),
      };
  const permitted = await roomAccesses(transaction, tripId);
  if (!existing) {
    await client.createRoom(
      roomId,
      { defaultAccesses: [], usersAccesses: permitted },
      { idempotent: true },
    );
  } else {
    await applyRoomAccesses(roomId, permitted);
  }
  await client.sendYjsBinaryUpdate(roomId, encodePlanDocument(initial));
  await transaction.yjsDocument.update({
    where: { tripId },
    data: { docState: Buffer.from(encodePlanDocument(initial)) },
  });
  return initial;
}

export async function authorizeRealtime(userId: string, tripId: string) {
  // Repair any server-proven pending date operation before issuing fresh room
  // credentials. A bare Yjs/SQL mismatch without intent fails closed.
  const { syncItinerary } = await import("@/modules/planning/server/itinerary-sync-service");
  await syncItinerary(tripId, userId);
  // identifyUser issues identity only. Provider room ACLs remain authoritative
  // if a permission cutover races immediately after the serialized sync.
  const response = await liveblocksServer().identifyUser(userId);
  if (response.status !== 200) {
    throw new AppError({
      code: "REALTIME_AUTH_FAILED",
      message: "Realtime authorization failed.",
      status: 503,
    });
  }
  return JSON.parse(response.body) as unknown;
}
