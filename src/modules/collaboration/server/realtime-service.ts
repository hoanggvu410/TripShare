import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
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

export interface RealtimeStep {
  step: string;
  ms: number;
  failed?: true;
}

// WA-A5: per-request step timings for POST /realtime-auth. WA-F2: the itinerary-sync hint and the
// webhook open a store too. Every other caller of the timed helpers (date change, cutovers) runs
// untimed.
const realtimeTimings = new AsyncLocalStorage<RealtimeStep[]>();

/** Runs `run` with `steps` collecting its timeRealtimeStep entries. */
/** Chạy một hàm và thu thập thời gian từng bước. */
export function withRealtimeTimings<T>(steps: RealtimeStep[], run: () => Promise<T>): Promise<T> {
  return realtimeTimings.run(steps, run);
}

/** One metadata-only JSON line per realtime request. Callers must never pass IDs or content. */
/** Ghi một dòng log về thời gian thực, không chứa dữ liệu riêng. */
export function logRealtimeEvent(event: string, fields: Record<string, unknown>): void {
  console.info(JSON.stringify({ level: "info", event, ...fields }));
}

/** Times one database or Liveblocks step of realtime-auth. `step` is a fixed label, never data. */
/** Đo thời gian một bước gọi database hoặc Liveblocks. */
export async function timeRealtimeStep<T>(step: string, run: () => Promise<T>): Promise<T> {
  const steps = realtimeTimings.getStore();
  if (!steps) return run();
  const startedAt = performance.now();
  let failed = false;
  try {
    return await run();
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    steps.push({
      step,
      ms: Math.round(performance.now() - startedAt),
      ...(failed ? { failed: true as const } : {}),
    });
  }
}

/** Tạo các ngày của lịch trình từ ngày bắt đầu đến ngày kết thúc. */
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

/** Lấy danh sách quyền vào phòng theo thành viên chuyến đi. */
export async function roomAccesses(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<RoomAccesses> {
  const trip = await timeRealtimeStep("db.roomAccesses", () =>
    transaction.trip.findUnique({
      where: { id: tripId },
      select: {
        planMode: true,
        members: {
          where: { user: { status: UserStatus.ACTIVE } },
          select: { userId: true, role: true },
        },
      },
    }),
  );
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

/**
 * True when the room ACL is exactly what applyRoomAccesses would write for `permitted`: no
 * default or group access, and the same users with the same permissions. Anything else, even a
 * harmless difference in order or format, counts as a mismatch so the caller repairs it.
 */
/** Kiểm tra quyền của phòng đã đúng chưa. */
export function roomAccessesMatch(
  room: {
    defaultAccesses: readonly string[];
    usersAccesses: RoomAccesses;
    groupsAccesses: RoomAccesses;
  },
  permitted: RoomAccesses,
): boolean {
  if (room.defaultAccesses.length > 0 || Object.keys(room.groupsAccesses).length > 0) return false;
  const actual = Object.entries(room.usersAccesses);
  if (actual.length !== Object.keys(permitted).length) return false;
  return actual.every(([userId, permissions]) => {
    const expected = Object.hasOwn(permitted, userId) ? permitted[userId] : undefined;
    return (
      Array.isArray(permissions) &&
      Array.isArray(expected) &&
      permissions.length === expected.length &&
      permissions.every((permission, index) => permission === expected[index])
    );
  });
}

/** Cập nhật quyền vào phòng cho đúng thành viên. */
async function applyRoomAccesses(roomId: string, permitted: RoomAccesses): Promise<void> {
  const client = liveblocksServer();
  const room = await timeRealtimeStep("lb.getRoom.acl", () => client.getRoom(roomId));
  const usersAccesses = Object.fromEntries(
    Object.keys(room.usersAccesses).map((userId) => [userId, null]),
  );
  const groupsAccesses = Object.fromEntries(
    Object.keys(room.groupsAccesses).map((groupId) => [groupId, null]),
  );
  await timeRealtimeStep("lb.updateRoom.acl", () =>
    client.updateRoom(roomId, {
      defaultAccesses: [],
      usersAccesses: { ...usersAccesses, ...permitted },
      groupsAccesses,
    }),
  );
}

/** Tải snapshot lịch trình từ Liveblocks. */
export async function fetchRoomSnapshot(roomId: string): Promise<PlanDocumentSnapshot> {
  const binary = await timeRealtimeStep("lb.getYjs", () =>
    liveblocksServer().getYjsDocumentAsBinaryUpdate(roomId),
  );
  return decodePlanSnapshot(new Uint8Array(binary));
}

/** Khôi phục dữ liệu từ phòng cách ly. */
async function recoverQuarantine(
  transaction: Prisma.TransactionClient,
  tripId: string,
  quarantine: NonNullable<Awaited<ReturnType<typeof getRoomOrNull>>>,
): Promise<void> {
  const client = liveblocksServer();
  const canonicalId = canonicalRoomId(tripId);
  const quarantineId = quarantineRoomId(tripId);

  // Read accesses first: it throws TRIP_NOT_FOUND when this database does not own the Trip, so a
  // shared Liveblocks project never loses another environment's room to this recovery.
  const permitted = await roomAccesses(transaction, tripId);
  const snapshot = await fetchRoomSnapshot(quarantineId);
  const existing = await timeRealtimeStep("lb.getRoom.canonical", () => getRoomOrNull(canonicalId));
  if (existing) {
    // A failed recreation may have left an incomplete canonical room. The
    // access-cleared quarantine remains the recovery source.
    await timeRealtimeStep("lb.deleteRoom.canonical", () => client.deleteRoom(canonicalId));
  }
  await timeRealtimeStep("lb.createRoom", () =>
    client.createRoom(
      canonicalId,
      {
        defaultAccesses: [],
        usersAccesses: permitted,
        metadata: quarantine.metadata,
      },
      { idempotent: true },
    ),
  );
  await timeRealtimeStep("lb.sendYjs", () =>
    client.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(snapshot)),
  );
  await applyRoomAccesses(canonicalId, permitted);
  if (JSON.stringify(await fetchRoomSnapshot(canonicalId)) !== JSON.stringify(snapshot)) {
    throw new AppError({
      code: "REALTIME_CUTOVER_IN_PROGRESS",
      message: "Realtime room recovery is still in progress.",
      status: 503,
    });
  }
  await timeRealtimeStep("lb.deleteRoom.quarantine", () => client.deleteRoom(quarantineId));
}

/** Bảo đảm phòng tồn tại và có dữ liệu (chạy khi đang giữ khóa). */
export async function ensureRoomUnderLock(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<PlanDocumentSnapshot> {
  const client = liveblocksServer();
  const roomId = canonicalRoomId(tripId);
  // WA-F2: the quarantine room, the canonical room and the canonical Yjs state are independent
  // reads, so issue them together. Under the Trip lock nothing renames or recreates the rooms
  // meanwhile. The canonical reads are used only when there is no quarantine to recover; after a
  // recovery they are read again, exactly as before. Settled results keep every error where the
  // sequential code threw it.
  const [quarantineRead, canonicalRead, yjsRead] = await Promise.allSettled([
    timeRealtimeStep("lb.getRoom.quarantine", () => getRoomOrNull(quarantineRoomId(tripId))),
    timeRealtimeStep("lb.getRoom.canonical", () => getRoomOrNull(roomId)),
    timeRealtimeStep("lb.getYjs", () => client.getYjsDocumentAsBinaryUpdate(roomId)),
  ]);
  if (quarantineRead.status === "rejected") throw quarantineRead.reason;
  const recovered = quarantineRead.value !== null;
  if (quarantineRead.value) await recoverQuarantine(transaction, tripId, quarantineRead.value);
  let existing;
  if (recovered) {
    existing = await timeRealtimeStep("lb.getRoom.canonical", () => getRoomOrNull(roomId));
  } else {
    if (canonicalRead.status === "rejected") throw canonicalRead.reason;
    existing = canonicalRead.value;
  }
  if (existing) {
    let snapshot: PlanDocumentSnapshot | undefined;
    try {
      if (recovered) {
        snapshot = await fetchRoomSnapshot(roomId);
      } else {
        if (yjsRead.status === "rejected") throw yjsRead.reason;
        snapshot = decodePlanSnapshot(new Uint8Array(yjsRead.value));
      }
    } catch {
      const binary = await timeRealtimeStep("lb.getYjs", () =>
        client.getYjsDocumentAsBinaryUpdate(roomId),
      );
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

  const trip = await timeRealtimeStep("db.yjsDocument.read", () =>
    transaction.trip.findUnique({
      where: { id: tripId },
      select: { startDate: true, endDate: true, yjsDocument: { select: { docState: true } } },
    }),
  );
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
    await timeRealtimeStep("lb.createRoom", () =>
      client.createRoom(
        roomId,
        { defaultAccesses: [], usersAccesses: permitted },
        { idempotent: true },
      ),
    );
  } else {
    await applyRoomAccesses(roomId, permitted);
  }
  await timeRealtimeStep("lb.sendYjs", () =>
    client.sendYjsBinaryUpdate(roomId, encodePlanDocument(initial)),
  );
  await timeRealtimeStep("db.yjsDocument.write", () =>
    transaction.yjsDocument.update({
      where: { tripId },
      data: { docState: Buffer.from(encodePlanDocument(initial)) },
    }),
  );
  return initial;
}

/** One line per realtime-auth request: path, fallback reason, step timings, error code. No IDs. */
/** Ghi log cho một lần cấp quyền thời gian thực. */
function logRealtimeAuth(fields: Record<string, unknown>): void {
  logRealtimeEvent("realtime_auth", fields);
}

/**
 * Checks access and repairs the room before a connection. Planning implements it
 * (`prepareRealtimeConnect`); `src/app` passes it in, because collaboration ranks below planning.
 */
export type PrepareRealtimeConnect = (
  tripId: string,
  userId: string,
) => Promise<{ path: "fast" | "full"; reason?: string }>;

/** Kiểm tra quyền và cấp token vào phòng chỉnh sửa chung. */
export async function authorizeRealtime(
  userId: string,
  tripId: string,
  prepareConnect: PrepareRealtimeConnect,
) {
  const steps: RealtimeStep[] = [];
  const startedAt = performance.now();
  let connect: { path: "fast" | "full"; reason?: string } | undefined;
  try {
    const body = await realtimeTimings.run(steps, async () => {
      // Repair any server-proven pending date operation before issuing fresh room
      // credentials. A bare Yjs/SQL mismatch without intent fails closed. WA-A5: the full
      // sync runs only when a read-only check under the Trip lock finds something to repair.
      connect = await prepareConnect(tripId, userId);
      // identifyUser issues identity only. Provider room ACLs remain authoritative
      // if a permission cutover races immediately after the serialized sync.
      const response = await timeRealtimeStep("lb.identifyUser", () =>
        liveblocksServer().identifyUser(userId),
      );
      if (response.status !== 200) {
        throw new AppError({
          code: "REALTIME_AUTH_FAILED",
          message: "Realtime authorization failed.",
          status: 503,
        });
      }
      return JSON.parse(response.body) as unknown;
    });
    logRealtimeAuth({
      outcome: "ok",
      ...connect,
      totalMs: Math.round(performance.now() - startedAt),
      steps,
    });
    return body;
  } catch (error) {
    logRealtimeAuth({
      outcome: "error",
      code:
        error instanceof AppError ? error.code : error instanceof Error ? error.name : "unknown",
      ...connect,
      totalMs: Math.round(performance.now() - startedAt),
      steps,
    });
    throw error;
  }
}
