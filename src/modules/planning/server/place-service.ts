import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { PlaceDto } from "@/modules/planning/domain/dto";
import type { CreatePlaceInput, UpdatePlaceInput } from "@/modules/planning/domain/validation";
import { activitySnippet } from "@/modules/trips/domain/activity";
import { recordTripActivity } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { requirePlanAccess } from "@/modules/planning/server/plan-access";
import { lockTripRealtime, ensureRoomUnderLock } from "@/modules/collaboration/server";

const placeProjection = {
  id: true,
  tripId: true,
  name: true,
  address: true,
  category: true,
  latitude: true,
  longitude: true,
  addedBy: true,
  createdAt: true,
} satisfies Prisma.PlaceSelect;

type ProjectedPlace = Prisma.PlaceGetPayload<{ select: typeof placeProjection }>;

/** Đổi dòng địa điểm thành dữ liệu trả về. */
function placeDto(place: ProjectedPlace): PlaceDto {
  return { ...place, createdAt: place.createdAt.toISOString() };
}

/** Tìm địa điểm, không có thì báo lỗi. */
async function requirePlace(
  transaction: Prisma.TransactionClient,
  tripId: string,
  placeId: string,
) {
  const place = await transaction.place.findFirst({
    where: { id: placeId, tripId, archivedAt: null },
    select: placeProjection,
  });
  if (!place) {
    throw new AppError({ code: "PLACE_NOT_FOUND", message: "Place was not found.", status: 404 });
  }
  return place;
}

/** Lấy danh sách địa điểm của chuyến đi. */
export async function listPlaces(userId: string, tripId: string): Promise<PlaceDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    const places = await transaction.place.findMany({
      where: { tripId, archivedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: placeProjection,
    });
    return places.map(placeDto);
  });
}

/** Lấy một địa điểm. */
export async function getPlace(userId: string, tripId: string, placeId: string): Promise<PlaceDto> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    return placeDto(await requirePlace(transaction, tripId, placeId));
  });
}

/** Thêm địa điểm mới. */
export async function createPlace(
  userId: string,
  tripId: string,
  input: CreatePlaceInput,
): Promise<PlaceDto> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId, true);
    const place = await transaction.place.create({
      data: {
        ...input,
        address: input.address ?? null,
        category: input.category ?? null,
        tripId,
        addedBy: userId,
      },
      select: placeProjection,
    });
    await recordTripActivity(transaction, {
      tripId,
      actorId: userId,
      type: "PLACE_ADDED",
      data: { placeId: place.id, name: activitySnippet(place.name) },
    });
    return placeDto(place);
  });
}

/** Sửa địa điểm. */
export async function updatePlace(
  userId: string,
  tripId: string,
  placeId: string,
  input: UpdatePlaceInput,
): Promise<PlaceDto> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId, true);
    await requirePlace(transaction, tripId, placeId);
    const place = await transaction.place.update({
      where: { id: placeId, archivedAt: null },
      data: input,
      select: placeProjection,
    });
    return placeDto(place);
  });
}

/** Xóa (lưu trữ) địa điểm. */
export async function deletePlace(userId: string, tripId: string, placeId: string): Promise<void> {
  await prisma.$transaction(
    async (transaction) => {
      await lockTripRealtime(transaction, tripId);
      await requirePlanAccess(transaction, userId, tripId, true);
      await requirePlace(transaction, tripId, placeId);
      const snapshot = await ensureRoomUnderLock(transaction, tripId);
      if (snapshot.days.some((day) => day.items.some((item) => item.placeId === placeId))) {
        throw new AppError({
          code: "PLACE_IN_USE",
          message: "Remove this place from the itinerary before deleting it.",
          status: 409,
        });
      }
      await transaction.place.update({
        where: { id: placeId, archivedAt: null },
        data: { archivedAt: new Date() },
      });
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}
