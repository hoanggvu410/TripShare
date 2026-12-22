// Plan 41 L7: the owner copies their own trip to new dates. The copy keeps the saved places, the
// plan, the checklist (unticked, unassigned), the cover and the budget; it leaves out members,
// expenses, photos, polls, bookings and the activity log.
import "server-only";

import { TripRole, UserStatus } from "@/generated/prisma/client";
import { decodePlanSnapshot } from "@/modules/collaboration/domain/yjs-document";
import type { PublicPlanSnapshotV1 } from "@/modules/community/domain/dto";
import { referencedPlaceIds } from "@/modules/community/domain/projector";
import type {
  DuplicateTripDto,
  DuplicateTripInput,
} from "@/modules/community/domain/duplicate-trip";
import { authoritativeSnapshot } from "@/modules/community/server/public-plan-service";
import { createTripFromSnapshot } from "@/modules/community/server/snapshot-trip";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

const DAY_MS = 86_400_000;

/** Số ngày của chuyến đi theo ngày bắt đầu và kết thúc. */
function tripLength(startDate: Date, endDate: Date): number {
  return Math.round((endDate.getTime() - startDate.getTime()) / DAY_MS) + 1;
}

/**
 * Lịch trình đủ ngày của chuyến đi: giữ ngày đã có, thêm ngày trống còn thiếu, và thêm các địa
 * điểm đã lưu chưa xếp vào ngày nào.
 */
function completeSnapshot(
  snapshot: PublicPlanSnapshotV1,
  dayCount: number,
  unscheduled: PublicPlanSnapshotV1["places"],
): PublicPlanSnapshotV1 {
  const byIndex = new Map(snapshot.days.map((day) => [day.dayIndex, day]));
  const length = Math.max(dayCount, ...snapshot.days.map((day) => day.dayIndex));
  return {
    ...snapshot,
    places: [...snapshot.places, ...unscheduled],
    days: Array.from(
      { length },
      (_, index) => byIndex.get(index + 1) ?? { dayIndex: index + 1, notes: null, items: [] },
    ),
  };
}

/** Nhân bản chuyến đi của chính mình sang ngày mới. Chỉ chủ chuyến đi. */
export async function duplicateTrip(
  userId: string,
  tripId: string,
  input: DuplicateTripInput,
): Promise<DuplicateTripDto> {
  return prisma.$transaction(
    async (transaction) => {
      const actor = await transaction.user.findUnique({
        where: { id: userId },
        select: { status: true },
      });
      if (!actor) {
        throw new AppError({
          code: "AUTH_REQUIRED",
          message: "Authentication is required.",
          status: 401,
        });
      }
      if (actor.status !== UserStatus.ACTIVE) {
        throw new AppError({
          code: "ACCOUNT_DISABLED",
          message: "This account is not active.",
          status: 403,
        });
      }
      const source = await transaction.trip.findFirst({
        where: { id: tripId, members: { some: { userId } } },
        select: {
          name: true,
          description: true,
          destination: true,
          startDate: true,
          endDate: true,
          currency: true,
          coverKey: true,
          budgetAmount: true,
          sourcePublicPlanId: true,
          sourceAuthorId: true,
          sourceAuthorNameSnapshot: true,
          members: { where: { userId }, select: { role: true } },
        },
      });
      if (!source) {
        throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
      }
      if (source.members[0]?.role !== TripRole.OWNER) {
        throw new AppError({
          code: "FORBIDDEN",
          message: "Only the trip owner can duplicate it.",
          status: 403,
        });
      }

      const planned = await authoritativeSnapshot(transaction, tripId);
      const stored = await transaction.yjsDocument.findUnique({
        where: { tripId },
        select: { docState: true },
      });
      const scheduled = new Set(
        stored ? referencedPlaceIds(decodePlanSnapshot(new Uint8Array(stored.docState))) : [],
      );
      const saved = await transaction.place.findMany({
        where: { tripId, archivedAt: null },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          address: true,
          latitude: true,
          longitude: true,
          category: true,
        },
      });
      const unscheduled = saved
        .filter((place) => !scheduled.has(place.id))
        .map((place, index) => ({
          key: `place_${planned.places.length + index + 1}`,
          name: place.name,
          address: place.address,
          latitude: place.latitude,
          longitude: place.longitude,
          category: place.category,
        }));
      const snapshot = completeSnapshot(
        planned,
        tripLength(source.startDate, source.endDate),
        unscheduled,
      );

      const name = input.name ?? source.name;
      const attribution =
        source.sourcePublicPlanId && source.sourceAuthorId
          ? {
              publicPlanId: source.sourcePublicPlanId,
              authorId: source.sourceAuthorId,
              authorNameSnapshot: source.sourceAuthorNameSnapshot ?? "",
            }
          : null;
      const trip = await createTripFromSnapshot(transaction, {
        userId,
        snapshot,
        startDate: input.startDate,
        name,
        description: source.description,
        destination: source.destination,
        currency: source.currency,
        coverKey: source.coverKey,
        attribution,
      });
      if (source.budgetAmount) {
        await transaction.trip.update({
          where: { id: trip.id },
          data: { budgetAmount: source.budgetAmount },
        });
      }
      const checklist = await transaction.tripChecklistItem.findMany({
        where: { tripId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { text: true },
      });
      if (checklist.length) {
        // Keep the order: createMany shares one timestamp, so space them by a millisecond.
        const base = Date.now();
        await transaction.tripChecklistItem.createMany({
          data: checklist.map((item, index) => ({
            tripId: trip.id,
            text: item.text,
            createdBy: userId,
            createdAt: new Date(base + index),
          })),
        });
      }
      return {
        id: trip.id,
        name,
        startDate: serializeCalendarDate(trip.startDate),
        endDate: serializeCalendarDate(trip.endDate),
      };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}
