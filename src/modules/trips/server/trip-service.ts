import "server-only";

import {
  PlanMode,
  Prisma,
  PublicPlanStatus,
  TripRole,
  UserStatus,
} from "@/generated/prisma/client";
import { createEmptyPlanDocument } from "@/modules/collaboration/domain/yjs-document";
import { parseCalendarDate, serializeCalendarDate } from "@/shared/calendar/calendar-date";
import type {
  ParsedCreateTripInput,
  UpdateTripCoverInput,
  UpdateTripInput,
} from "@/modules/trips/domain/validation";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { assertTripCurrencyChangeAllowed } from "@/modules/trips/server/trip-currency-guard";
import { withPermissionCutover, withTripDeletionCutover } from "@/modules/collaboration/server";

const tripProjection = {
  id: true,
  name: true,
  description: true,
  destination: true,
  startDate: true,
  endDate: true,
  currency: true,
  planMode: true,
  coverKey: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  sourcePublicPlanId: true,
  sourceAuthorNameSnapshot: true,
  sourcePublicPlan: { select: { status: true } },
} satisfies Prisma.TripSelect;

type ProjectedTrip = Prisma.TripGetPayload<{ select: typeof tripProjection }>;

function tripDto(trip: ProjectedTrip) {
  return {
    id: trip.id,
    name: trip.name,
    description: trip.description,
    destination: trip.destination,
    startDate: serializeCalendarDate(trip.startDate),
    endDate: serializeCalendarDate(trip.endDate),
    currency: trip.currency,
    planMode: trip.planMode,
    coverKey: trip.coverKey,
    createdBy: trip.createdBy,
    createdAt: trip.createdAt.toISOString(),
    updatedAt: trip.updatedAt.toISOString(),
  };
}

function tripAttribution(trip: ProjectedTrip) {
  if (!trip.sourcePublicPlanId || !trip.sourceAuthorNameSnapshot) return null;
  return {
    publicPlanId: trip.sourcePublicPlanId,
    authorName: trip.sourceAuthorNameSnapshot,
    publicLinkAvailable: trip.sourcePublicPlan?.status === PublicPlanStatus.PUBLISHED,
  };
}

async function requireActiveActor(transaction: Prisma.TransactionClient, userId: string) {
  const user = await transaction.user.findUnique({
    where: { id: userId },
    select: { status: true },
  });
  if (!user)
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  if (user.status !== UserStatus.ACTIVE) {
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  }
}

async function requireMembership(
  transaction: Prisma.TransactionClient,
  userId: string,
  tripId: string,
  ownerOnly = false,
) {
  await requireActiveActor(transaction, userId);
  const membership = await transaction.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { role: true },
  });
  if (!membership) {
    const exists = await transaction.trip.count({ where: { id: tripId } });
    if (!exists)
      throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
    throw new AppError({
      code: "FORBIDDEN",
      message: "You do not have access to this trip.",
      status: 403,
    });
  }
  if (ownerOnly && membership.role !== TripRole.OWNER) {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Trip owner access is required.",
      status: 403,
    });
  }
  return membership;
}

export async function createTrip(userId: string, input: ParsedCreateTripInput) {
  return prisma.$transaction(async (transaction) => {
    await requireActiveActor(transaction, userId);
    const trip = await transaction.trip.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        destination: input.destination,
        startDate: parseCalendarDate(input.startDate),
        endDate: parseCalendarDate(input.endDate),
        currency: input.currency,
        planMode: PlanMode.EDIT,
        createdBy: userId,
      },
      select: tripProjection,
    });
    await transaction.tripMember.create({
      data: { tripId: trip.id, userId, role: TripRole.OWNER },
    });
    await transaction.yjsDocument.create({
      data: { tripId: trip.id, docState: Buffer.from(createEmptyPlanDocument()) },
    });
    return { ...tripDto(trip), currentUserRole: TripRole.OWNER, attribution: null };
  });
}

export async function listTripsForUser(userId: string) {
  const memberships = await prisma.tripMember.findMany({
    where: { userId, user: { status: UserStatus.ACTIVE } },
    orderBy: [{ trip: { updatedAt: "desc" } }, { tripId: "desc" }],
    select: { role: true, trip: { select: tripProjection } },
  });
  return memberships.map(({ role, trip }) => ({ ...tripDto(trip), role }));
}

export async function getTripForUser(userId: string, tripId: string) {
  return prisma.$transaction(async (transaction) => {
    const membership = await requireMembership(transaction, userId, tripId);
    const trip = await transaction.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: tripProjection,
    });
    return {
      ...tripDto(trip),
      currentUserRole: membership.role,
      attribution: tripAttribution(trip),
    };
  });
}

export async function updateTrip(userId: string, tripId: string, input: UpdateTripInput) {
  if (input.startDate !== undefined || input.endDate !== undefined) {
    const { changeTripDates } = await import("@/modules/planning/server/date-change-service");
    await changeTripDates(userId, tripId, input);
    return getTripForUser(userId, tripId);
  }
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId, true);
    await assertTripCurrencyChangeAllowed(transaction, tripId, input.currency);
    const current = await transaction.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { startDate: true, endDate: true },
    });
    const startDate = input.startDate ? parseCalendarDate(input.startDate) : current.startDate;
    const endDate = input.endDate ? parseCalendarDate(input.endDate) : current.endDate;
    if (startDate > endDate) {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Start date must not be after end date.",
        status: 400,
      });
    }
    const trip = await transaction.trip.update({
      where: { id: tripId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.destination !== undefined ? { destination: input.destination } : {}),
        ...(input.startDate !== undefined ? { startDate } : {}),
        ...(input.endDate !== undefined ? { endDate } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
      },
      select: tripProjection,
    });
    return {
      ...tripDto(trip),
      currentUserRole: TripRole.OWNER,
      attribution: tripAttribution(trip),
    };
  });
}

// M9-F5: OWNER-only and independent of planMode. The Trip's PublicPlan keeps its own copy until
// the next publish/republish (plan 26 §3.3), so this never touches PublicPlan.
export async function updateTripCover(userId: string, tripId: string, input: UpdateTripCoverInput) {
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId, true);
    const trip = await transaction.trip.update({
      where: { id: tripId },
      data: { coverKey: input.coverKey },
      select: tripProjection,
    });
    return {
      ...tripDto(trip),
      currentUserRole: TripRole.OWNER,
      attribution: tripAttribution(trip),
    };
  });
}

export async function updateTripPlanMode(userId: string, tripId: string, mode: PlanMode) {
  return withPermissionCutover(
    tripId,
    async (transaction) => {
      await requireMembership(transaction, userId, tripId, true);
    },
    async (transaction) => {
      const trip = await transaction.trip.update({
        where: { id: tripId },
        data: { planMode: mode },
        select: { id: true, planMode: true },
      });
      return { tripId: trip.id, planMode: trip.planMode };
    },
  );
}

export async function deleteTrip(userId: string, tripId: string): Promise<void> {
  await withTripDeletionCutover(
    tripId,
    async (transaction) => {
      await requireMembership(transaction, userId, tripId, true);
    },
    async (transaction) => {
      await transaction.publicPlan.updateMany({
        where: { sourceTripId: tripId },
        data: { status: PublicPlanStatus.UNPUBLISHED, sourceTripId: null },
      });
      // Delete the relational itinerary projection first so Place's Restrict FK
      // remains a safety layer without preventing deletion of the whole Trip graph.
      await transaction.itinerary.deleteMany({ where: { tripId } });
      await transaction.trip.delete({ where: { id: tripId } });
    },
  );
}
