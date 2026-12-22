// Plan 41 L5: bookings of a trip (flights, trains, buses, stays, tickets) with their confirmation
// codes, so the group finds them in one place, also offline. Times are local to the place.
import { z } from "zod";

export const BOOKING_KINDS = [
  "flight",
  "train",
  "bus",
  "car",
  "stay",
  "activity",
  "other",
] as const;
export type BookingKind = (typeof BOOKING_KINDS)[number];

export const BOOKING_TITLE_MAX = 160;
export const BOOKING_CODE_MAX = 80;
export const BOOKING_ADDRESS_MAX = 500;
export const BOOKING_URL_MAX = 500;
export const BOOKING_NOTES_MAX = 1000;
/** Most bookings one trip may hold. */
export const BOOKING_MAX_PER_TRIP = 100;

/** "YYYY-MM-DDTHH:mm" local to the place, as typed in a datetime-local field. */
export const LOCAL_DATE_TIME =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/;

export interface BookingDto {
  id: string;
  kind: BookingKind;
  title: string;
  confirmationCode: string | null;
  startsAt: string | null;
  endsAt: string | null;
  address: string | null;
  url: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
}

export const BOOKING_ERRORS = {
  BOOKING_NOT_FOUND: {
    code: "BOOKING_NOT_FOUND",
    message: "This booking no longer exists.",
    status: 404,
  },
  BOOKINGS_FULL: {
    code: "BOOKINGS_FULL",
    message: `A trip holds at most ${BOOKING_MAX_PER_TRIP} bookings.`,
    status: 422,
  },
  NOT_BOOKING_OWNER: {
    code: "NOT_BOOKING_OWNER",
    message: "Only the person who added this booking or the trip owner can change or delete it.",
    status: 403,
  },
} as const;

/** Chuỗi tùy chọn: bỏ khoảng trắng, chuỗi rỗng thành null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : value === undefined ? undefined : null));

const localDateTime = z
  .string()
  .regex(LOCAL_DATE_TIME)
  .nullable()
  .optional()
  .transform((value) => (value === "" ? null : value));

const webUrl = z
  .string()
  .trim()
  .max(BOOKING_URL_MAX)
  .nullable()
  .optional()
  .refine(
    (value) => !value || /^https?:\/\/[^\s]+$/i.test(value),
    "Use a link that starts with http:// or https://.",
  )
  .transform((value) => (value ? value : value === undefined ? undefined : null));

const bookingFields = {
  kind: z.enum(BOOKING_KINDS),
  title: z.string().trim().min(1).max(BOOKING_TITLE_MAX),
  confirmationCode: optionalText(BOOKING_CODE_MAX),
  startsAt: localDateTime,
  endsAt: localDateTime,
  address: optionalText(BOOKING_ADDRESS_MAX),
  url: webUrl,
  notes: optionalText(BOOKING_NOTES_MAX),
};

/** Ngày giờ kết thúc không được trước ngày giờ bắt đầu. */
function endsAfterStart(input: { startsAt?: string | null; endsAt?: string | null }) {
  return !input.startsAt || !input.endsAt || input.endsAt >= input.startsAt;
}

export const createBookingSchema = z
  .strictObject(bookingFields)
  .refine(endsAfterStart, { message: "The end must not be before the start.", path: ["endsAt"] });
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const updateBookingSchema = z
  .strictObject({
    kind: bookingFields.kind.optional(),
    title: bookingFields.title.optional(),
    confirmationCode: bookingFields.confirmationCode,
    startsAt: bookingFields.startsAt,
    endsAt: bookingFields.endsAt,
    address: bookingFields.address,
    url: bookingFields.url,
    notes: bookingFields.notes,
  })
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "Change at least one field.",
  );
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;

/** Sắp xếp đặt chỗ: có giờ bắt đầu trước (sớm nhất trước), rồi tới cái chưa có giờ theo lúc thêm. */
export function sortBookings<T extends Pick<BookingDto, "startsAt" | "createdAt" | "id">>(
  bookings: T[],
): T[] {
  return [...bookings].sort((a, b) => {
    if (a.startsAt && b.startsAt && a.startsAt !== b.startsAt)
      return a.startsAt < b.startsAt ? -1 : 1;
    if (a.startsAt && !b.startsAt) return -1;
    if (!a.startsAt && b.startsAt) return 1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
}
