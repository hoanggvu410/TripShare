import "server-only";

import {
  buildTripCalendar,
  calendarFileName,
  type CalendarDay,
  type TripCalendarInput,
} from "@/modules/planning/domain/ics";
import {
  completeTripDays,
  type OfflineItinerary,
} from "@/modules/planning/domain/offline-itinerary";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import {
  buildItineraryText,
  type ItineraryTextInput,
} from "@/modules/planning/domain/itinerary-text";
import { getMaterializedItinerary } from "@/modules/planning/server/itinerary-service";
import { listBookings } from "@/modules/trips/server";
import { prisma } from "@/shared/db";

/** Đọc tên chuyến đi và các ngày, điểm của lịch trình; quyền xem do getMaterializedItinerary kiểm tra. */
async function loadItineraryDays(
  userId: string,
  tripId: string,
): Promise<{
  trip: { name: string; destination: string; startDate: Date; endDate: Date };
  days: CalendarDay[];
}> {
  const itinerary = await getMaterializedItinerary(userId, tripId);
  const placeIds = [
    ...new Set(itinerary.days.flatMap((day) => day.items.map((item) => item.placeId))),
  ];
  const [trip, places] = await Promise.all([
    prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { name: true, destination: true, startDate: true, endDate: true },
    }),
    // Archived places still have a name; the plan keeps showing them as removed stops.
    prisma.place.findMany({
      where: { tripId, id: { in: placeIds } },
      select: { id: true, name: true, address: true, latitude: true, longitude: true },
    }),
  ]);
  const byId = new Map(places.map((place) => [place.id, place]));
  return {
    trip,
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
  };
}

/** Tạo file .ics của lịch trình. */
export async function getTripCalendar(
  userId: string,
  tripId: string,
  options: { url: string; labels: TripCalendarInput["labels"]; now?: Date },
): Promise<{ fileName: string; body: string }> {
  const { trip, days } = await loadItineraryDays(userId, tripId);
  const body = buildTripCalendar({
    tripName: trip.name,
    destination: trip.destination,
    url: options.url,
    labels: options.labels,
    now: options.now ?? new Date(),
    days,
  });
  return { fileName: calendarFileName(trip.name), body };
}

/** Tạo lịch trình dạng chữ để dán vào tin nhắn. */
export async function getItineraryText(
  userId: string,
  tripId: string,
  options: Pick<ItineraryTextInput, "url" | "labels" | "formatDate">,
): Promise<string> {
  const { trip, days } = await loadItineraryDays(userId, tripId);
  return buildItineraryText({
    ...options,
    tripName: trip.name,
    destination: trip.destination,
    days,
  });
}

/** Lấy bản lịch trình để lưu trên thiết bị và đọc khi không có mạng (không chứa id người khác). */
export async function getOfflineItinerary(
  userId: string,
  tripId: string,
): Promise<OfflineItinerary> {
  const { trip, days } = await loadItineraryDays(userId, tripId);
  const bookings = await listBookings(userId, tripId);
  return {
    tripId,
    name: trip.name,
    destination: trip.destination,
    days: completeTripDays(
      days.map((day) => ({
        dayIndex: day.dayIndex,
        date: day.date,
        notes: day.notes,
        stops: day.stops.map((stop) => ({
          name: stop.name,
          address: stop.address,
          latitude: stop.latitude,
          longitude: stop.longitude,
          startTime: stop.startTime,
          notes: stop.notes,
        })),
      })),
      serializeCalendarDate(trip.startDate),
      serializeCalendarDate(trip.endDate),
    ),
    bookings: bookings.map((booking) => ({
      kind: booking.kind,
      title: booking.title,
      confirmationCode: booking.confirmationCode,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      address: booking.address,
      notes: booking.notes,
    })),
  };
}
