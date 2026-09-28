import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { PlaceDto } from "@/domain/plan/dto";
import type { CreatePlaceInput, UpdatePlaceInput } from "@/domain/plan/validation";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/http/errors";
import { requirePlanAccess } from "@/services/plan-access";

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

function placeDto(place: ProjectedPlace): PlaceDto {
  return { ...place, createdAt: place.createdAt.toISOString() };
}

async function requirePlace(
  transaction: Prisma.TransactionClient,
  tripId: string,
  placeId: string,
) {
  const place = await transaction.place.findFirst({
    where: { id: placeId, tripId },
    select: placeProjection,
  });
  if (!place) {
    throw new AppError({ code: "PLACE_NOT_FOUND", message: "Place was not found.", status: 404 });
  }
  return place;
}

export async function listPlaces(userId: string, tripId: string): Promise<PlaceDto[]> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    const places = await transaction.place.findMany({
      where: { tripId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: placeProjection,
    });
    return places.map(placeDto);
  });
}

export async function getPlace(userId: string, tripId: string, placeId: string): Promise<PlaceDto> {
  return prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId);
    return placeDto(await requirePlace(transaction, tripId, placeId));
  });
}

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
    return placeDto(place);
  });
}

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
      where: { id: placeId },
      data: input,
      select: placeProjection,
    });
    return placeDto(place);
  });
}

export async function deletePlace(userId: string, tripId: string, placeId: string): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    await requirePlanAccess(transaction, userId, tripId, true);
    await requirePlace(transaction, tripId, placeId);
    if (await transaction.itineraryItem.count({ where: { placeId } })) {
      throw new AppError({
        code: "PLACE_IN_USE",
        message: "Remove this place from the itinerary before deleting it.",
        status: 409,
      });
    }
    try {
      await transaction.place.delete({ where: { id: placeId } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new AppError({
          code: "PLACE_IN_USE",
          message: "Remove this place from the itinerary before deleting it.",
          status: 409,
        });
      }
      throw error;
    }
  });
}
