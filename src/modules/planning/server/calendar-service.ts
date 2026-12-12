import "server-only";

import {
  buildTripCalendar,
  calendarFileName,
  type TripCalendarInput,
} from "@/modules/planning/domain/ics";
import { getMaterializedItinerary } from "@/modules/planning/server/itinerary-service";
import { prisma } from "@/shared/db";

/** Tạo file .ics của lịch trình; quyền xem do getMaterializedItinerary kiểm tra. */
export async function getTripCalendar(
  userId: string,
  tripId: string,
  options: { url: string; labels: TripCalendarInput["labels"]; now?: Date },
): Promise<{ fileName: string; body: string }> {
  const itinerary = await getMaterializedItinerary(userId, tripId);
  const placeIds = [
    ...new Set(itinerary.days.flatMap((day) => day.items.map((item) => item.placeId))),
  ];
  const [trip, places] = await Promise.all([
    prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { name: true, destination: true },
    }),
    // Archived places still have a name; the plan keeps showing them as removed stops.
    prisma.place.findMany({
      where: { tripId, id: { in: placeIds } },
      select: { id: true, name: true, address: true, latitude: true, longitude: true },
    }),
  ]);
  const byId = new Map(places.map((place) => [place.id, place]));
  const body = buildTripCalendar({
    tripName: trip.name,
    destination: trip.destination,
    url: options.url,
    labels: options.labels,
    now: options.now ?? new Date(),
    days: itinerary.days.map((day) => ({
      id: day.id,
      date: day.date,
      dayIndex: day.dayIndex,
      notes: day.notes,
      stops: day.items.flatMap((item) => {
        const place = byId.get(item.placeId);
        if (!place) return [];
        return [
          {
            id: item.id,
            name: place.name,
            address: place.address,
            latitude: place.latitude,
            longitude: place.longitude,
            startTime: item.startTime,
            notes: item.notes,
          },
        ];
      }),
    })),
  });
  return { fileName: calendarFileName(trip.name), body };
}
