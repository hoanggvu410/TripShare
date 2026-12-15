// Plan 40 K4: the copy of a trip's itinerary a person keeps on their device to read without a
// network. Plain data, no ids of other people; the browser validates it again when it reads it
// back from IndexedDB, because that store is not under our control.
import { z } from "zod";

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

export const offlineItinerarySchema = z.object({
  tripId: z.string().min(1).max(64),
  name: text(300),
  destination: text(300),
  days: z.array(daySchema).max(400),
});

export type OfflineStop = z.infer<typeof stopSchema>;
export type OfflineDay = z.infer<typeof daySchema>;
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
