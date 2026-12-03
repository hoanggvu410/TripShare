import "server-only";

import type { ItineraryDto } from "@/modules/planning/domain/dto";
import { isItineraryDateInRange } from "@/modules/planning/domain/itinerary";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";

/** Kiểm tra ngày của lịch trình nằm trong chuyến đi. */
export function validateItineraryDate(date: Date, startDate: Date, endDate: Date): void {
  if (!isItineraryDateInRange(date, startDate, endDate)) {
    throw new AppError({
      code: "ITINERARY_DATE_OUT_OF_RANGE",
      message: "Itinerary date must be inside the Trip date range.",
      status: 422,
    });
  }
}

/** Lấy lịch trình đã lưu trong database. */
export async function getMaterializedItinerary(
  userId: string,
  tripId: string,
): Promise<ItineraryDto> {
  return prisma.$transaction(async (transaction) => {
    const access = await requirePlanAccess(transaction, userId, tripId);
    const trip = await transaction.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { startDate: true, endDate: true },
    });
    const days = await transaction.itinerary.findMany({
      where: { tripId },
      orderBy: [{ dayIndex: "asc" }, { id: "asc" }],
      select: {
        id: true,
        tripId: true,
        date: true,
        dayIndex: true,
        notes: true,
        items: {
          orderBy: [{ order: "asc" }, { id: "asc" }],
          select: {
            id: true,
            placeId: true,
            order: true,
            startTime: true,
            notes: true,
            place: { select: { tripId: true, archivedAt: true } },
          },
        },
      },
    });

    return {
      tripId,
      planMode: access.planMode,
      days: days.map((day) => {
        validateItineraryDate(day.date, trip.startDate, trip.endDate);
        return {
          id: day.id,
          date: serializeCalendarDate(day.date),
          dayIndex: day.dayIndex,
          notes: day.notes,
          items: day.items.map(({ place, startTime, ...item }) => {
            if (place.tripId !== tripId) {
              throw new AppError({
                code: "ITINERARY_TRIP_MISMATCH",
                message: "Itinerary items must reference Places from the same Trip.",
                status: 409,
              });
            }
            return {
              ...item,
              ...(place.archivedAt ? { removedPlace: true } : {}),
              startTime: startTime
                ? `${String(startTime.getUTCHours()).padStart(2, "0")}:${String(startTime.getUTCMinutes()).padStart(2, "0")}`
                : null,
            };
          }),
        };
      }),
    };
  });
}
