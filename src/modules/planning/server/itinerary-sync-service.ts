import "server-only";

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
  timeRealtimeStep,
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

function sameDates(
  left: { startDate: string; endDate: string },
  right: { startDate: string; endDate: string },
) {
  return left.startDate === right.startDate && left.endDate === right.endDate;
}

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
      const trip = await timeRealtimeStep("db.tripState", () =>
        transaction.trip.findUnique({
          where: { id: tripId },
          select: { startDate: true, endDate: true, yjsDocument: { select: { docState: true } } },
        }),
      );
      if (!trip) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      let binary = new Uint8Array(
        await timeRealtimeStep("lb.getYjs", () =>
          liveblocksServer().getYjsDocumentAsBinaryUpdate(canonicalRoomId(tripId)),
        ),
      );
      let snapshot = decodePlanSnapshot(binary);
      const sql = sqlDateBounds(trip);
      const intent = await timeRealtimeStep("lb.getRoom.intent", () =>
        readValidatedDateIntent(transaction, tripId),
      );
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

/** Why a realtime connect needs the full sync (WA-A5). */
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

/**
 * Read-only proof, under the same per-Trip lock as every server-side Plan writer, that syncOnce
 * would change nothing: no quarantine to recover; the canonical room and a valid Yjs state
 * exist; the room metadata holds no date intent (valid or forged); the room ACL already equals
 * the DB permissions; the Yjs calendar equals the SQL dates; and the stored snapshot, which
 * materializePlan writes in the same transaction as the relational read model, equals the
 * current Yjs state. Returns `null` in that case, otherwise the first reason found. It never
 * writes to Liveblocks or SQL. Access errors (401/403/404) are thrown in syncOnce's order.
 */
async function connectFallbackReason(
  tripId: string,
  userId: string,
): Promise<RealtimeConnectFallback | null> {
  return prisma.$transaction(
    async (transaction) => {
      await timeRealtimeStep("db.lock", () => lockTripRealtime(transaction, tripId));
      const trip = await timeRealtimeStep("db.trip", () =>
        transaction.trip.findUnique({
          where: { id: tripId },
          select: { startDate: true, endDate: true, yjsDocument: { select: { docState: true } } },
        }),
      );
      if (!trip) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      await timeRealtimeStep("db.access", () => requirePlanAccess(transaction, userId, tripId));
      const permitted = await roomAccesses(transaction, tripId);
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
      if (quarantine) return "quarantine";
      if (!room) return "room_missing";
      if (!binary) return "yjs_unreadable";
      if (!trip.yjsDocument) return "state_missing";
      try {
        if (decodeDateIntent(room.metadata.pendingDateChange)) return "date_pending";
      } catch {
        // Forged or corrupt metadata: the full sync rejects it with UNAUTHORIZED_DATE_STATE.
        return "date_pending";
      }
      if (!roomAccessesMatch(room, permitted)) return "acl";
      let current;
      try {
        current = decodePlanSnapshot(binary);
      } catch {
        return "yjs_unreadable";
      }
      const sql = sqlDateBounds(trip);
      if (!planMatchesDateRange(current, sql.startDate, sql.endDate)) return "date_mismatch";
      let stored;
      try {
        stored = decodePlanSnapshot(new Uint8Array(trip.yjsDocument.docState));
      } catch {
        return "read_model_stale";
      }
      return JSON.stringify(stored) === JSON.stringify(current) ? null : "read_model_stale";
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/**
 * WA-A5 fast realtime connect. Runs the full syncItinerary (pending date repair, quarantine
 * recovery, missing room creation, ACL refresh, fail-closed calendar check, materialization)
 * only when connectFallbackReason finds something for it to do; otherwise the caller goes
 * straight to identifyUser. A failed check (provider or SQL error, 503) also falls back so the
 * full sync and its retry policy decide; access errors are thrown unchanged.
 */
export async function prepareRealtimeConnect(
  tripId: string,
  userId: string,
): Promise<{ path: "fast" | "full"; reason?: RealtimeConnectFallback }> {
  let reason: RealtimeConnectFallback | null;
  try {
    reason = await timeRealtimeStep("connect.check", () => connectFallbackReason(tripId, userId));
  } catch (error) {
    if (error instanceof AppError && error.status !== 503) throw error;
    reason = "check_failed";
  }
  if (reason === null) return { path: "fast" };
  await syncItinerary(tripId, userId);
  return { path: "full", reason };
}
