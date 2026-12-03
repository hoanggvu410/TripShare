import "server-only";

import type { RoomAccesses } from "@liveblocks/node";

import { Prisma } from "@/generated/prisma/client";
import { decodeDateIntent } from "@/modules/planning/domain/date-intent";
import {
  matchesAuthorizedDateTarget,
  planMatchesDateRange,
} from "@/modules/planning/domain/date-transform";
import { decodePlanSnapshot } from "@/modules/collaboration/domain/yjs-document";
import { parseCalendarDate } from "@/shared/calendar/calendar-date";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import {
  canonicalRoomId,
  getRoomOrNull,
  liveblocksServer,
  lockTripRealtime,
  ensureRoomUnderLock,
  quarantineRoomId,
  roomAccesses,
  roomAccessesMatch,
  logRealtimeEvent,
  timeRealtimeStep,
  withRealtimeTimings,
  type RealtimeStep,
} from "@/modules/collaboration/server";
import { applyPendingDateUnderLock } from "@/modules/planning/server/date-change-service";
import {
  assertDateState,
  clearDateIntent,
  readValidatedDateIntent,
  sqlDateBounds,
} from "@/modules/planning/server/date-intent-service";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";
import { materializePlan } from "@/modules/planning/server/plan-materialization";

/** So sánh khoảng ngày giống nhau. */
function sameDates(
  left: { startDate: string; endDate: string },
  right: { startDate: string; endDate: string },
) {
  return left.startDate === right.startDate && left.endDate === right.endDate;
}

/** Đồng bộ lịch trình từ Liveblocks vào database một lần. */
async function syncOnce(tripId: string, userId?: string) {
  let clearIntentAfterCommit = false;
  const result = await prisma.$transaction(
    async (transaction) => {
      await timeRealtimeStep("db.lock", () => lockTripRealtime(transaction, tripId));
      // Dev, CI and production share one Liveblocks project (plan 25 Q4), so the webhook can name
      // a room another database owns. Check the Trip before touching Liveblocks: room recovery
      // deletes and recreates rooms, and must never do that for another environment's Trip.
      const owned = await timeRealtimeStep("db.trip", () =>
        transaction.trip.findUnique({
          where: { id: tripId },
          select: { id: true },
        }),
      );
      if (!owned) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      if (userId) {
        await timeRealtimeStep("db.access", () => requirePlanAccess(transaction, userId, tripId));
      }
      await ensureRoomUnderLock(transaction, tripId);
      // WA-F2: the three reads below are independent of each other and run only after every
      // write above, so issue them together. They are then examined in the original order, so the
      // first error is the one the sequential code would have thrown. Writes stay ordered.
      const [tripRead, binaryRead, intentRead] = await Promise.allSettled([
        timeRealtimeStep("db.tripState", () =>
          transaction.trip.findUnique({
            where: { id: tripId },
            select: { startDate: true, endDate: true, yjsDocument: { select: { docState: true } } },
          }),
        ),
        timeRealtimeStep("lb.getYjs", () =>
          liveblocksServer().getYjsDocumentAsBinaryUpdate(canonicalRoomId(tripId)),
        ),
        timeRealtimeStep("lb.getRoom.intent", () => readValidatedDateIntent(transaction, tripId)),
      ]);
      if (tripRead.status === "rejected") throw tripRead.reason;
      const trip = tripRead.value;
      if (!trip) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      if (binaryRead.status === "rejected") throw binaryRead.reason;
      let binary = new Uint8Array(binaryRead.value);
      let snapshot = decodePlanSnapshot(binary);
      const sql = sqlDateBounds(trip);
      if (intentRead.status === "rejected") throw intentRead.reason;
      const intent = intentRead.value;
      if (!intent) {
        assertDateState(planMatchesDateRange(snapshot, sql.startDate, sql.endDate));
      } else {
        assertDateState(Boolean(trip.yjsDocument));
        const baseline = decodePlanSnapshot(new Uint8Array(trip.yjsDocument!.docState));
        const from = { startDate: intent.fromStartDate, endDate: intent.fromEndDate };
        const to = { startDate: intent.toStartDate, endDate: intent.toEndDate };
        const yjsIsTarget = sameDates(sql, from)
          ? matchesAuthorizedDateTarget(
              baseline,
              snapshot,
              from.startDate,
              from.endDate,
              to.startDate,
              to.endDate,
            )
          : planMatchesDateRange(snapshot, to.startDate, to.endDate) &&
            baseline.days.length === snapshot.days.length &&
            baseline.days.every((day, index) => day.id === snapshot.days[index].id);
        const yjsIsFrom = planMatchesDateRange(snapshot, from.startDate, from.endDate);
        if (sameDates(sql, from) && yjsIsTarget) {
          await transaction.trip.update({
            where: { id: tripId },
            data: {
              startDate: parseCalendarDate(to.startDate),
              endDate: parseCalendarDate(to.endDate),
            },
          });
          clearIntentAfterCommit = true;
        } else if (sameDates(sql, to) && yjsIsTarget) {
          clearIntentAfterCommit = true;
        } else if (sameDates(sql, from) && yjsIsFrom && intent.phase === "PREPARED") {
          const applied = await timeRealtimeStep("date.apply", () =>
            applyPendingDateUnderLock(transaction, tripId, snapshot, intent),
          );
          binary = applied.binary;
          snapshot = applied.snapshot;
          await transaction.trip.update({
            where: { id: tripId },
            data: {
              startDate: parseCalendarDate(to.startDate),
              endDate: parseCalendarDate(to.endDate),
            },
          });
          clearIntentAfterCommit = true;
        } else {
          assertDateState(false);
        }
      }
      await timeRealtimeStep("db.materialize", () =>
        materializePlan(transaction, tripId, snapshot, binary),
      );
      return { tripId, dayCount: snapshot.days.length };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  if (clearIntentAfterCommit) {
    await timeRealtimeStep("lb.clearIntent", () => clearDateIntent(tripId));
  }
  return result;
}

/** Đồng bộ lịch trình, thử lại khi lỗi. */
export async function syncItinerary(tripId: string, userId?: string) {
  const delays = [500, 1_000, 2_000];
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await timeRealtimeStep(`sync.attempt${attempt + 1}`, () => syncOnce(tripId, userId));
    } catch (error) {
      if (error instanceof AppError && error.status !== 503) throw error;
      if (attempt === 3) throw error;
      await timeRealtimeStep(
        `sync.retryWait${attempt + 1}`,
        () => new Promise((resolve) => setTimeout(resolve, delays[attempt])),
      );
    }
  }
  throw new Error("Unreachable itinerary sync state.");
}

/** Why a realtime connect or hint needs the full sync (WA-A5, WA-F2). */
export type RealtimeConnectFallback =
  | "quarantine"
  | "room_missing"
  | "yjs_unreadable"
  | "state_missing"
  | "date_pending"
  | "acl"
  | "date_mismatch"
  | "read_model_stale"
  | "check_failed";

type LiveRoom = NonNullable<Awaited<ReturnType<typeof getRoomOrNull>>>;

interface LiveEvidence {
  quarantine: LiveRoom | null;
  room: LiveRoom | null;
  binary: Uint8Array | null;
}

interface StoredEvidence {
  trip: {
    startDate: Date;
    endDate: Date;
    yjsDocument: { docState: Uint8Array | Buffer } | null;
  };
  permitted: RoomAccesses;
}

type Assessment = { reason: RealtimeConnectFallback } | { reason: null; dayCount: number };

/** Quarantine room, canonical room and canonical Yjs state: three independent provider reads. */
/** Đọc trạng thái phòng trên Liveblocks. */
async function readLiveEvidence(tripId: string): Promise<LiveEvidence> {
  const roomId = canonicalRoomId(tripId);
  const [quarantine, room, binary] = await Promise.all([
    timeRealtimeStep("lb.getRoom.quarantine", () => getRoomOrNull(quarantineRoomId(tripId))),
    timeRealtimeStep("lb.getRoom.canonical", () => getRoomOrNull(roomId)),
    timeRealtimeStep("lb.getYjs", () =>
      liveblocksServer()
        .getYjsDocumentAsBinaryUpdate(roomId)
        .then(
          (value) => new Uint8Array(value),
          () => null,
        ),
    ),
  ]);
  return { quarantine, room, binary };
}

const TRIP_STATE_SELECT = {
  startDate: true,
  endDate: true,
  yjsDocument: { select: { docState: true } },
} as const;

/**
 * Pure comparison shared by the locked connect check and the lock-free proof: returns `null`
 * (with the Plan's day count) when syncOnce would change nothing, otherwise the first reason.
 * Nothing to persist means: no quarantine to recover; the canonical room and a valid Yjs state
 * exist; the room metadata holds no date intent (valid or forged); the room ACL already equals
 * the DB permissions; the Yjs calendar equals the SQL dates; and the stored snapshot, which
 * materializePlan writes in the same transaction as the relational read model, equals the
 * current Yjs state.
 */
/** So trạng thái phòng với database để biết có cần sửa. */
function assessEvidence(live: LiveEvidence, stored: StoredEvidence): Assessment {
  const { quarantine, room, binary } = live;
  const { trip, permitted } = stored;
  if (quarantine) return { reason: "quarantine" };
  if (!room) return { reason: "room_missing" };
  if (!binary) return { reason: "yjs_unreadable" };
  if (!trip.yjsDocument) return { reason: "state_missing" };
  try {
    if (decodeDateIntent(room.metadata.pendingDateChange)) return { reason: "date_pending" };
  } catch {
    // Forged or corrupt metadata: the full sync rejects it with UNAUTHORIZED_DATE_STATE.
    return { reason: "date_pending" };
  }
  if (!roomAccessesMatch(room, permitted)) return { reason: "acl" };
  let current;
  try {
    current = decodePlanSnapshot(binary);
  } catch {
    return { reason: "yjs_unreadable" };
  }
  const sql = sqlDateBounds(trip);
  if (!planMatchesDateRange(current, sql.startDate, sql.endDate)) {
    return { reason: "date_mismatch" };
  }
  let storedSnapshot;
  try {
    storedSnapshot = decodePlanSnapshot(new Uint8Array(trip.yjsDocument.docState));
  } catch {
    return { reason: "read_model_stale" };
  }
  return JSON.stringify(storedSnapshot) === JSON.stringify(current)
    ? { reason: null, dayCount: current.days.length }
    : { reason: "read_model_stale" };
}

/**
 * Read-only proof, under the same per-Trip lock as every server-side Plan writer, that syncOnce
 * would change nothing (see assessEvidence). Returns `null` in that case, otherwise the first
 * reason found. It never writes to Liveblocks or SQL. Access errors (401/403/404) are thrown in
 * syncOnce's order. WA-F2: this is now only the authoritative second look for a connect whose
 * lock-free proof (lockFreeAssessment) found a reason.
 */
/** Tìm lý do phải đi đường kết nối đầy đủ. */
async function connectFallbackReason(
  tripId: string,
  userId: string,
): Promise<RealtimeConnectFallback | null> {
  return prisma.$transaction(
    async (transaction) => {
      await timeRealtimeStep("db.lock", () => lockTripRealtime(transaction, tripId));
      const trip = await timeRealtimeStep("db.trip", () =>
        transaction.trip.findUnique({ where: { id: tripId }, select: TRIP_STATE_SELECT }),
      );
      if (!trip) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      await timeRealtimeStep("db.access", () => requirePlanAccess(transaction, userId, tripId));
      const permitted = await roomAccesses(transaction, tripId);
      const live = await readLiveEvidence(tripId);
      return assessEvidence(live, { trip, permitted }).reason;
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/**
 * WA-F2 lock-free proof that syncOnce would change nothing, using the same evidence as
 * connectFallbackReason. It takes no advisory lock, so it neither waits for nor delays a writer.
 *
 * Order matters for what a concurrent writer can hide. (1) Cheap SQL checks first, in syncOnce's
 * order: the Trip exists in this database (a shared Liveblocks project can name another
 * environment's room, so no provider call is made before this) and the caller may read the Plan.
 * (2) The provider reads. (3) Only then the SQL evidence, in one REPEATABLE READ snapshot so the
 * dates, stored snapshot and member permissions are one consistent state. Reading SQL after the
 * provider means a permission or date change committed before the SQL read is compared with the
 * provider state read earlier and shows up as a difference. A writer that has not committed yet
 * is finished by that writer, and every later client update, webhook and connect re-runs this
 * proof. Any difference, partial state or error makes the caller run the full sync.
 */
/** Đánh giá trạng thái mà không giữ khóa. */
async function lockFreeAssessment(tripId: string, userId?: string): Promise<Assessment> {
  const owned = await timeRealtimeStep("db.trip", () =>
    prisma.trip.findUnique({ where: { id: tripId }, select: { id: true } }),
  );
  if (!owned) {
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  }
  if (userId) {
    await timeRealtimeStep("db.access", () => requirePlanAccess(prisma, userId, tripId));
  }
  const live = await readLiveEvidence(tripId);
  const stored = await timeRealtimeStep("db.snapshot", () =>
    prisma.$transaction(
      async (transaction) => {
        const trip = await transaction.trip.findUnique({
          where: { id: tripId },
          select: TRIP_STATE_SELECT,
        });
        if (!trip) {
          throw new AppError({
            code: "TRIP_NOT_FOUND",
            message: "Trip was not found.",
            status: 404,
          });
        }
        return { trip, permitted: await roomAccesses(transaction, tripId) };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 10_000 },
    ),
  );
  return assessEvidence(live, stored);
}

/**
 * WA-A5 fast realtime connect. Runs the full syncItinerary (pending date repair, quarantine
 * recovery, missing room creation, ACL refresh, fail-closed calendar check, materialization)
 * only when the checks find something for it to do; otherwise the caller goes straight to
 * identifyUser. WA-F2: the first look is the lock-free proof, so a connect neither waits for a
 * running sync nor delays one. If it finds a reason, the former check under the Trip lock decides
 * (a concurrent sync may just have fixed it); a reason there runs the full sync. A failed check
 * (provider or SQL error, 503) also falls back so the full sync and its retry policy decide;
 * access errors are thrown unchanged.
 */
/** Chuẩn bị phòng trước khi người dùng kết nối. */
export async function prepareRealtimeConnect(
  tripId: string,
  userId: string,
): Promise<{ path: "fast" | "full"; reason?: RealtimeConnectFallback }> {
  let reason: RealtimeConnectFallback | null;
  try {
    reason = (await timeRealtimeStep("connect.check", () => lockFreeAssessment(tripId, userId)))
      .reason;
    if (reason !== null) {
      reason = await timeRealtimeStep("connect.checkLocked", () =>
        connectFallbackReason(tripId, userId),
      );
    }
  } catch (error) {
    if (error instanceof AppError && error.status !== 503) throw error;
    reason = "check_failed";
  }
  if (reason === null) return { path: "fast" };
  await syncItinerary(tripId, userId);
  return { path: "full", reason };
}

/**
 * WA-F2: the routine persistence hint (POST /itinerary-sync, and the Liveblocks webhook, which has
 * no caller). Answers like a successful sync without taking the advisory lock when the lock-free
 * proof shows there is nothing to persist or repair; any reason or failed check runs the unchanged
 * full syncItinerary (same lock, same retries). Access errors are thrown unchanged. One
 * `realtime_hint` log line per call: path, reason, timings, error code; no IDs or content.
 */
/** Đồng bộ lịch trình khi có tín hiệu thay đổi. */
export async function syncItineraryHint(
  tripId: string,
  userId?: string,
): Promise<{ tripId: string; dayCount: number }> {
  const steps: RealtimeStep[] = [];
  const startedAt = performance.now();
  const source = userId ? "hint" : "webhook";
  let outcome: { path: "fast" | "full"; reason?: RealtimeConnectFallback } | undefined;
  try {
    const result = await withRealtimeTimings(steps, async () => {
      let proof: Assessment;
      try {
        proof = await timeRealtimeStep("hint.check", () => lockFreeAssessment(tripId, userId));
      } catch (error) {
        if (error instanceof AppError && error.status !== 503) throw error;
        proof = { reason: "check_failed" };
      }
      if (proof.reason === null) {
        outcome = { path: "fast" };
        return { tripId, dayCount: proof.dayCount };
      }
      outcome = { path: "full", reason: proof.reason };
      return syncItinerary(tripId, userId);
    });
    logRealtimeEvent("realtime_hint", {
      outcome: "ok",
      source,
      ...outcome,
      totalMs: Math.round(performance.now() - startedAt),
      steps,
    });
    return result;
  } catch (error) {
    // The shared Liveblocks project makes the webhook name other environments' Trips; the route
    // acknowledges those, so they are not worth a log line each.
    const foreign = !userId && error instanceof AppError && error.code === "TRIP_NOT_FOUND";
    if (!foreign) {
      logRealtimeEvent("realtime_hint", {
        outcome: "error",
        source,
        code:
          error instanceof AppError ? error.code : error instanceof Error ? error.name : "unknown",
        ...outcome,
        totalMs: Math.round(performance.now() - startedAt),
        steps,
      });
    }
    throw error;
  }
}
