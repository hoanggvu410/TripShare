// Plan 40 K4: the copy of a trip's itinerary a person keeps on their device to read without a
// network. Plain data, no ids of other people; the browser validates it again when it reads it
// back from IndexedDB, because that store is not under our control.
import { z } from "zod";

import { BOOKING_KINDS, LOCAL_DATE_TIME } from "@/modules/trips/domain/booking";

const text = (max: number) => z.string().max(max);

const stopSchema = z.object({
  name: text(300),
  address: text(500).nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  /** "HH:MM" or null. */
  startTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
  notes: text(2000).nullable(),
});

const daySchema = z.object({
  dayIndex: z.number().int().min(1).max(400),
  /** "YYYY-MM-DD". */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: text(4000).nullable(),
  stops: z.array(stopSchema).max(300),
});

const bookingSchema = z.object({
  kind: z.enum(BOOKING_KINDS),
  title: text(160),
  confirmationCode: text(80).nullable(),
  /** "YYYY-MM-DDTHH:mm" or null. */
  startsAt: z.string().regex(LOCAL_DATE_TIME).nullable(),
  endsAt: z.string().regex(LOCAL_DATE_TIME).nullable(),
  address: text(500).nullable(),
  notes: text(1000).nullable(),
});

export const offlineItinerarySchema = z.object({
  tripId: z.string().min(1).max(64),
  name: text(300),
  destination: text(300),
  days: z.array(daySchema).max(400),
  /** Plan 41 L5. Copies saved before bookings existed have no such field. */
  bookings: z.array(bookingSchema).max(100).optional(),
});

export type OfflineStop = z.infer<typeof stopSchema>;
export type OfflineDay = z.infer<typeof daySchema>;
export type OfflineBooking = z.infer<typeof bookingSchema>;
export type OfflineItinerary = z.infer<typeof offlineItinerarySchema>;

/** Kiểm tra dữ liệu là một lịch trình offline hợp lệ; sai thì trả null. */
export function parseOfflineItinerary(value: unknown): OfflineItinerary | null {
  const result = offlineItinerarySchema.safeParse(value);
  return result.success ? result.data : null;
}

/** Khóa lưu một chuyến đi trong kho offline. */
export function offlineItineraryKey(tripId: string): string {
  return `itinerary:${tripId}`;
}

/**
 * Plan 41 L0: một chuyến chưa ai mở màn hình lịch trình thì chưa có ngày nào được lưu; bản offline
 * vẫn phải có đủ các ngày từ ngày đi tới ngày về (ngày trống thì không có điểm dừng).
 */
export function completeTripDays(
  days: OfflineDay[],
  startDate: string,
  endDate: string,
): OfflineDay[] {
  const byDate = new Map(days.map((day) => [day.date, day]));
  const result: OfflineDay[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= end && result.length < 400) {
    const date = cursor.toISOString().slice(0, 10);
    result.push(byDate.get(date) ?? { dayIndex: result.length + 1, date, notes: null, stops: [] });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}
