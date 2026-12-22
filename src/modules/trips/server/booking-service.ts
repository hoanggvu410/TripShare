// Plan 41 L5: bookings of a trip. Every member may add one; the person who added it or the OWNER
// changes or deletes it.
import "server-only";

import { Prisma, TripRole } from "@/generated/prisma/client";
import {
  BOOKING_ERRORS,
  BOOKING_MAX_PER_TRIP,
  type BookingDto,
  type BookingKind,
  type CreateBookingInput,
  sortBookings,
  type UpdateBookingInput,
} from "@/modules/trips/domain/booking";
import { requireMembership } from "@/modules/trips/server/trip-access";
import { recordTripActivity } from "@/modules/trips/server/activity-service";
import { activitySnippet } from "@/modules/trips/domain/activity";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

const bookingSelect = {
  id: true,
  kind: true,
  title: true,
  confirmationCode: true,
  startsAt: true,
  endsAt: true,
  address: true,
  url: true,
  notes: true,
  createdBy: true,
  createdAt: true,
} satisfies Prisma.TripBookingSelect;

type BookingRow = Prisma.TripBookingGetPayload<{ select: typeof bookingSelect }>;

/** Đổi bản ghi thành DTO. */
function toDto(row: BookingRow): BookingDto {
  return { ...row, kind: row.kind as BookingKind, createdAt: row.createdAt.toISOString() };
}

/** Báo lỗi nếu giờ kết thúc trước giờ bắt đầu. */
function assertOrder(startsAt: string | null, endsAt: string | null) {
  if (startsAt && endsAt && endsAt < startsAt) {
    throw new AppError({
      code: "VALIDATION_ERROR",
      message: "The end must not be before the start.",
      status: 400,
    });
  }
}

/** Tìm một đặt chỗ của chuyến đi hoặc báo không tìm thấy. */
async function findBooking(
  transaction: Prisma.TransactionClient,
  tripId: string,
  bookingId: string,
) {
  const row = await transaction.tripBooking.findFirst({
    where: { id: bookingId, tripId },
    select: bookingSelect,
  });
  if (!row) throw new AppError(BOOKING_ERRORS.BOOKING_NOT_FOUND);
  return row;
}

/** Lấy các đặt chỗ của chuyến đi, sớm nhất trước. */
export async function listBookings(userId: string, tripId: string): Promise<BookingDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    const rows = await transaction.tripBooking.findMany({
      where: { tripId },
      select: bookingSelect,
    });
    return sortBookings(rows.map(toDto));
  });
}

/** Thêm một đặt chỗ. */
export async function createBooking(
  userId: string,
  tripId: string,
  input: CreateBookingInput,
): Promise<BookingDto> {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId);
    // Serializes concurrent adds so the cap holds.
    await transaction.$queryRaw`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
    if ((await transaction.tripBooking.count({ where: { tripId } })) >= BOOKING_MAX_PER_TRIP) {
      throw new AppError(BOOKING_ERRORS.BOOKINGS_FULL);
    }
    assertOrder(input.startsAt ?? null, input.endsAt ?? null);
    const row = await transaction.tripBooking.create({
      data: {
        tripId,
        kind: input.kind,
        title: input.title,
        confirmationCode: input.confirmationCode ?? null,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        address: input.address ?? null,
        url: input.url ?? null,
        notes: input.notes ?? null,
        createdBy: userId,
      },
      select: bookingSelect,
    });
    await recordTripActivity(transaction, {
      tripId,
      actorId: userId,
      type: "BOOKING_ADDED",
      data: { bookingId: row.id, title: activitySnippet(row.title), kind: input.kind },
    });
    return toDto(row);
  });
}

/** Kiểm tra người thao tác là người thêm đặt chỗ hoặc chủ chuyến đi. */
function assertCanManage(row: BookingRow, userId: string, role: TripRole) {
  if (row.createdBy !== userId && role !== TripRole.OWNER) {
    throw new AppError(BOOKING_ERRORS.NOT_BOOKING_OWNER);
  }
}

/** Sửa một đặt chỗ. */
export async function updateBooking(
  userId: string,
  tripId: string,
  bookingId: string,
  input: UpdateBookingInput,
): Promise<BookingDto> {
  return prisma.$transaction(async (transaction) => {
    const membership = await requireMembership(transaction, userId, tripId);
    const current = await findBooking(transaction, tripId, bookingId);
    assertCanManage(current, userId, membership.role);
    const startsAt = input.startsAt === undefined ? current.startsAt : input.startsAt;
    const endsAt = input.endsAt === undefined ? current.endsAt : input.endsAt;
    assertOrder(startsAt, endsAt);
    const data: Prisma.TripBookingUpdateInput = {};
    for (const key of [
      "kind",
      "title",
      "confirmationCode",
      "startsAt",
      "endsAt",
      "address",
      "url",
      "notes",
    ] as const) {
      if (input[key] !== undefined) Object.assign(data, { [key]: input[key] });
    }
    const row = await transaction.tripBooking.update({
      where: { id: current.id },
      data,
      select: bookingSelect,
    });
    return toDto(row);
  });
}

/** Xóa một đặt chỗ. */
export async function deleteBooking(
  userId: string,
  tripId: string,
  bookingId: string,
): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    const membership = await requireMembership(transaction, userId, tripId);
    const current = await findBooking(transaction, tripId, bookingId);
    assertCanManage(current, userId, membership.role);
    await transaction.tripBooking.delete({ where: { id: current.id } });
  });
}
