import "server-only";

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
  liveblocksServer,
  lockTripRealtime,
  ensureRoomUnderLock,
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
      await lockTripRealtime(transaction, tripId);
      // Dev, CI and production share one Liveblocks project (plan 25 Q4), so the webhook can name
      // a room another database owns. Check the Trip before touching Liveblocks: room recovery
      // deletes and recreates rooms, and must never do that for another environment's Trip.
      const owned = await transaction.trip.findUnique({
        where: { id: tripId },
        select: { id: true },
      });
      if (!owned) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      if (userId) await requirePlanAccess(transaction, userId, tripId);
      await ensureRoomUnderLock(transaction, tripId);
      const trip = await transaction.trip.findUnique({
        where: { id: tripId },
        select: { startDate: true, endDate: true, yjsDocument: { select: { docState: true } } },
      });
      if (!trip) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      let binary = new Uint8Array(
        await liveblocksServer().getYjsDocumentAsBinaryUpdate(canonicalRoomId(tripId)),
      );
      let snapshot = decodePlanSnapshot(binary);
      const sql = sqlDateBounds(trip);
      const intent = await readValidatedDateIntent(transaction, tripId);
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
          const applied = await applyPendingDateUnderLock(transaction, tripId, snapshot, intent);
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
      await materializePlan(transaction, tripId, snapshot, binary);
      return { tripId, dayCount: snapshot.days.length };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  if (clearIntentAfterCommit) await clearDateIntent(tripId);
  return result;
}

export async function syncItinerary(tripId: string, userId?: string) {
  const delays = [500, 1_000, 2_000];
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await syncOnce(tripId, userId);
    } catch (error) {
      if (error instanceof AppError && error.status !== 503) throw error;
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
  throw new Error("Unreachable itinerary sync state.");
}
