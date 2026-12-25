import "server-only";

import * as Y from "yjs";

import type { Prisma } from "@/generated/prisma/client";
import { TripRole } from "@/generated/prisma/client";
import {
  DateShrinkConflict,
  dateChangeSteps,
  planMatchesDateRange,
  transformDateRange,
} from "@/modules/planning/domain/date-transform";
import {
  encodeDateIntent,
  newDateIntent,
  type PendingDateChange,
} from "@/modules/planning/domain/date-intent";
import {
  decodePlanDocument,
  decodePlanSnapshot,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import { applyCalendarTransformation } from "@/modules/planning/domain/yjs-mutations";
import { parseCalendarDate } from "@/shared/calendar/calendar-date";
import type { UpdateTripInput } from "@/modules/trips/domain/validation";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import {
  canonicalRoomId,
  liveblocksServer,
  quarantineRoomId,
  lockTripRealtime,
  ensureRoomUnderLock,
  fetchRoomSnapshot,
  logRealtimeEvent,
  roomAccesses,
} from "@/modules/collaboration/server";
import {
  assertDateState,
  clearDateIntent,
  readValidatedDateIntent,
  sqlDateBounds,
  writeDateIntent,
} from "@/modules/planning/server/date-intent-service";
import { materializePlan } from "@/modules/planning/server/plan-materialization";
import { assertTripCurrencyChangeAllowed } from "@/modules/trips/server";

/** Tạo lỗi đang đồng bộ ngày chuyến đi. */
const pendingError = () =>
  new AppError({
    code: "DATE_CHANGE_SYNC_PENDING",
    message: "Trip dates are syncing with the collaborative plan.",
    status: 503,
  });

/** Kiểm tra hai lịch trình có cùng cấu trúc ngày. */
function sameCalendarTopology(actual: PlanDocumentSnapshot, expected: PlanDocumentSnapshot) {
  return (
    actual.days.length === expected.days.length &&
    actual.days.every(
      (day, index) =>
        day.id === expected.days[index].id &&
        day.date === expected.days[index].date &&
        day.dayIndex === expected.days[index].dayIndex,
    )
  );
}

/** Lấy dữ liệu lịch trình hiện tại từ Liveblocks. */
async function currentBinary(tripId: string) {
  return new Uint8Array(
    await liveblocksServer().getYjsDocumentAsBinaryUpdate(canonicalRoomId(tripId)),
  );
}

/** Chờ và xác nhận phòng đã đúng lịch mới. */
async function verifyTarget(tripId: string, expected: PlanDocumentSnapshot) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const binary = await currentBinary(tripId);
    const snapshot = decodePlanSnapshot(binary);
    if (sameCalendarTopology(snapshot, expected)) return { binary, snapshot };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw pendingError();
}

/** Đổi ngày không làm mất điểm dừng. */
async function applyNonDestructiveDateChange(
  tripId: string,
  initial: PlanDocumentSnapshot,
  intent: PendingDateChange,
) {
  const sourceBinary = await currentBinary(tripId);
  const document = decodePlanDocument(sourceBinary);
  const source = decodePlanSnapshot(sourceBinary);
  assertDateState(JSON.stringify(source) === JSON.stringify(initial));
  const { snapshot: target } = transformDateRange(
    source,
    intent.fromStartDate,
    intent.fromEndDate,
    intent.toStartDate,
    intent.toEndDate,
  );
  const stateVector = Y.encodeStateVector(document);
  applyCalendarTransformation(document, target);
  await liveblocksServer().sendYjsBinaryUpdate(
    canonicalRoomId(tripId),
    Y.encodeStateAsUpdate(document, stateVector),
  );
  return verifyTarget(tripId, target);
}

/** Thu hồi mọi quyền vào phòng. */
async function clearAllAccesses(roomId: string) {
  const client = liveblocksServer();
  const room = await client.getRoom(roomId);
  await client.updateRoom(roomId, {
    defaultAccesses: [],
    usersAccesses: Object.fromEntries(Object.keys(room.usersAccesses).map((id) => [id, null])),
    groupsAccesses: Object.fromEntries(Object.keys(room.groupsAccesses).map((id) => [id, null])),
  });
}

/** Tạo lại phòng sau khi rút ngắn số ngày. */
async function recreateAfterShrink(
  transaction: Prisma.TransactionClient,
  tripId: string,
  snapshot: PlanDocumentSnapshot,
  metadata: Record<string, string | string[]>,
) {
  const client = liveblocksServer();
  const permitted = await roomAccesses(transaction, tripId);
  const canonicalId = canonicalRoomId(tripId);
  await client.createRoom(
    canonicalId,
    { defaultAccesses: [], usersAccesses: permitted, metadata },
    { idempotent: true },
  );
  await client.updateRoom(canonicalId, { defaultAccesses: [], usersAccesses: permitted, metadata });
  await client.sendYjsBinaryUpdate(canonicalId, encodePlanDocument(snapshot));
  await verifyTarget(tripId, snapshot);
  await client.deleteRoom(quarantineRoomId(tripId));
}

/** Rút ngắn chuyến đi, đóng phòng an toàn rồi áp ngày mới. */
async function applyShrinkWithCutover(
  transaction: Prisma.TransactionClient,
  tripId: string,
  intent: PendingDateChange,
) {
  const client = liveblocksServer();
  const canonicalId = canonicalRoomId(tripId);
  const quarantineId = quarantineRoomId(tripId);
  await clearAllAccesses(canonicalId);
  await client.updateRoomId({ currentRoomId: canonicalId, newRoomId: quarantineId });
  // The room is now fenced from all writers. Persist the intent before the
  // destructive calendar transformation, then copy it to the new canonical.
  await client.updateRoom(quarantineId, {
    metadata: { pendingDateChange: encodeDateIntent(intent) },
  });
  const quarantine = await client.getRoom(quarantineId);
  const finalSnapshot = await fetchRoomSnapshot(quarantineId);
  assertDateState(
    planMatchesDateRange(finalSnapshot, intent.fromStartDate, intent.fromEndDate) &&
      typeof quarantine.metadata.pendingDateChange === "string",
  );
  let target: PlanDocumentSnapshot;
  try {
    target = transformDateRange(
      finalSnapshot,
      intent.fromStartDate,
      intent.fromEndDate,
      intent.toStartDate,
      intent.toEndDate,
    ).snapshot;
  } catch (error) {
    if (error instanceof DateShrinkConflict) {
      await recreateAfterShrink(transaction, tripId, finalSnapshot, quarantine.metadata);
      await clearDateIntent(tripId);
      throw new AppError({
        code: "DATE_SHRINK_CONFLICT",
        message: error.message,
        status: 409,
      });
    }
    throw error;
  }
  await recreateAfterShrink(transaction, tripId, target, quarantine.metadata);
  return verifyTarget(tripId, target);
}

/** Áp việc đổi ngày đang chờ (khi đang giữ khóa). */
export async function applyPendingDateUnderLock(
  transaction: Prisma.TransactionClient,
  tripId: string,
  initial: PlanDocumentSnapshot,
  intent: PendingDateChange,
) {
  const result =
    intent.operationKind === "SHRINK"
      ? await applyShrinkWithCutover(transaction, tripId, intent)
      : await applyNonDestructiveDateChange(tripId, initial, intent);
  await writeDateIntent(tripId, { ...intent, phase: "YJS_APPLIED" });
  return result;
}

/**
 * Changes the Trip dates together with the other edited fields. Moving a trip and changing its
 * length at once runs as two changes, each with its own lock and recovery intent. The dates read
 * here only choose the steps; every step checks the owner and reads the dates again under the lock.
 */
/** Đổi ngày bắt đầu, kết thúc của chuyến đi. */
export async function changeTripDates(
  userId: string,
  tripId: string,
  input: UpdateTripInput,
): Promise<void> {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: { startDate: true, endDate: true },
  });
  if (!trip) return applyDateStep(userId, tripId, input);
  const from = sqlDateBounds(trip);
  const steps = dateChangeSteps(from, {
    startDate: input.startDate ?? from.startDate,
    endDate: input.endDate ?? from.endDate,
  });
  for (const step of steps) await applyDateStep(userId, tripId, { ...input, ...step });
}

/** Thực hiện một bước đổi ngày trong khóa của chuyến đi. */
async function applyDateStep(
  userId: string,
  tripId: string,
  input: UpdateTripInput,
): Promise<void> {
  let clearAfterCommit = false;
  try {
    await prisma.$transaction(
      async (transaction) => {
        await lockTripRealtime(transaction, tripId);
        const membership = await transaction.tripMember.findUnique({
          where: { tripId_userId: { tripId, userId } },
          select: { role: true, user: { select: { status: true } } },
        });
        if (membership?.role !== TripRole.OWNER || membership.user.status !== "ACTIVE") {
          throw new AppError({
            code: "FORBIDDEN",
            message: "Trip owner access is required.",
            status: 403,
          });
        }
        const currentCurrency = await assertTripCurrencyChangeAllowed(
          transaction,
          tripId,
          input.currency,
        );
        const trip = await transaction.trip.findUniqueOrThrow({
          where: { id: tripId },
          select: { startDate: true, endDate: true },
        });
        const from = sqlDateBounds(trip);
        const to = {
          startDate: input.startDate ?? from.startDate,
          endDate: input.endDate ?? from.endDate,
        };
        if (to.startDate > to.endDate) {
          throw new AppError({
            code: "VALIDATION_ERROR",
            message: "Start date must not be after end date.",
            status: 400,
          });
        }
        await ensureRoomUnderLock(transaction, tripId);
        assertDateState((await readValidatedDateIntent(transaction, tripId)) === null);
        const sourceBinary = await currentBinary(tripId);
        const source = decodePlanSnapshot(sourceBinary);
        assertDateState(planMatchesDateRange(source, from.startDate, from.endDate));
        let kind: PendingDateChange["operationKind"];
        try {
          ({ kind } = transformDateRange(
            source,
            from.startDate,
            from.endDate,
            to.startDate,
            to.endDate,
          ));
        } catch (error) {
          if (error instanceof DateShrinkConflict) {
            throw new AppError({
              code: "DATE_SHRINK_CONFLICT",
              message: error.message,
              status: 409,
            });
          }
          throw error;
        }
        const intent = newDateIntent(
          userId,
          from.startDate,
          from.endDate,
          to.startDate,
          to.endDate,
          kind,
        );
        if (kind !== "SHRINK") await writeDateIntent(tripId, intent);
        const applied = await applyPendingDateUnderLock(transaction, tripId, source, intent);
        assertDateState(planMatchesDateRange(applied.snapshot, to.startDate, to.endDate));
        await transaction.trip.update({
          where: { id: tripId },
          data: {
            startDate: parseCalendarDate(to.startDate),
            endDate: parseCalendarDate(to.endDate),
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.destination !== undefined ? { destination: input.destination } : {}),
            ...(input.currency !== undefined ? { currency: input.currency } : {}),
            // Same rule as updateTrip: a budget is an amount in the old currency.
            ...(input.currency !== undefined && input.currency !== currentCurrency
              ? { budgetAmount: null }
              : {}),
          },
        });
        await materializePlan(transaction, tripId, applied.snapshot, applied.binary);
        clearAfterCommit = true;
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
    if (clearAfterCommit) await clearDateIntent(tripId);
  } catch (error) {
    if (error instanceof AppError && error.status !== 503) throw error;
    // The person only sees "syncing", so keep the real reason in the log (no IDs or content).
    logRealtimeEvent("trip_date_change_failed", {
      code:
        error instanceof AppError ? error.code : error instanceof Error ? error.name : "unknown",
    });
    throw pendingError();
  }
}
