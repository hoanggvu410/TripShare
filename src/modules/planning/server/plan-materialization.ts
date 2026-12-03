import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { PlanDocumentSnapshot } from "@/modules/collaboration/domain/yjs-document";
import { parseCalendarDate } from "@/shared/calendar/calendar-date";
import { AppError } from "@/shared/http/errors";

/** Ghi lịch trình từ Yjs vào các bảng database. */
export async function materializePlan(
  transaction: Prisma.TransactionClient,
  tripId: string,
  snapshot: PlanDocumentSnapshot,
  binary: Uint8Array,
) {
  const ids = [...new Set(snapshot.days.flatMap((day) => day.items.map((item) => item.placeId)))];
  if (ids.length) {
    const places = await transaction.place.findMany({
      where: { id: { in: ids } },
      select: { id: true, tripId: true, archivedAt: true },
    });
    const byId = new Map(places.map((place) => [place.id, place]));
    for (const id of ids) {
      const place = byId.get(id);
      if (!place || place.tripId !== tripId) {
        throw new AppError({
          code: "INVALID_PLAN_PLACE",
          message: "Plan contains an unknown or cross-Trip Place.",
          status: 409,
        });
      }
      // A same-Trip archived Place is a known tombstone, not an invalid FK.
    }
  }
  await transaction.yjsDocument.update({
    where: { tripId },
    data: { docState: Buffer.from(binary) },
  });
  await transaction.itinerary.deleteMany({ where: { tripId } });
  for (const day of snapshot.days) {
    await transaction.itinerary.create({
      data: {
        id: day.id,
        tripId,
        date: parseCalendarDate(day.date),
        dayIndex: day.dayIndex,
        notes: day.notes ?? null,
        items: {
          create: day.items.map((item) => ({
            id: item.id,
            placeId: item.placeId,
            order: item.order,
            notes: item.notes ?? null,
            startTime: item.startTime ? new Date(`1970-01-01T${item.startTime}:00.000Z`) : null,
          })),
        },
      },
    });
  }
}
