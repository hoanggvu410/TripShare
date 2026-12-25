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
import { revalidatePublicPlanPage } from "@/shared/cache/public-plan-page";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { assertTripCurrencyChangeAllowed } from "@/modules/trips/server/trip-currency-guard";
import { requireActiveActor, requireMembership } from "@/modules/trips/server/trip-access";
import { recordTripActivity } from "@/modules/trips/server/activity-service";
import { deleteStoredFiles } from "@/modules/trips/server/trip-photo-service";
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
  // Wave D: the first photo is the cover (D-D7).
  photos: {
    where: { position: 0 },
    take: 1,
    select: { url: true, width: true, height: true, caption: true },
  },
} satisfies Prisma.TripSelect;

type ProjectedTrip = Prisma.TripGetPayload<{ select: typeof tripProjection }>;

/** Đổi dòng chuyến đi thành dữ liệu trả về. */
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
    coverPhoto: trip.photos.at(0) ?? null,
    createdBy: trip.createdBy,
    createdAt: trip.createdAt.toISOString(),
    updatedAt: trip.updatedAt.toISOString(),
  };
}

/** Thông tin tác giả gốc khi chuyến đi được sao chép. */
function tripAttribution(trip: ProjectedTrip) {
  if (!trip.sourcePublicPlanId || !trip.sourceAuthorNameSnapshot) return null;
  return {
    publicPlanId: trip.sourcePublicPlanId,
    authorName: trip.sourceAuthorNameSnapshot,
    publicLinkAvailable: trip.sourcePublicPlan?.status === PublicPlanStatus.PUBLISHED,
  };
}

/** Tạo chuyến đi mới. */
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
    await recordTripActivity(transaction, {
      tripId: trip.id,
      actorId: userId,
      type: "TRIP_CREATED",
      data: {},
    });
    return { ...tripDto(trip), currentUserRole: TripRole.OWNER, attribution: null };
  });
}

/** Lấy danh sách chuyến đi của người dùng. */
export async function listTripsForUser(userId: string) {
  const memberships = await prisma.tripMember.findMany({
    where: { userId, user: { status: UserStatus.ACTIVE } },
    orderBy: [{ trip: { updatedAt: "desc" } }, { tripId: "desc" }],
    select: { role: true, trip: { select: tripProjection } },
  });
  return memberships.map(({ role, trip }) => ({ ...tripDto(trip), role }));
}

/** Lấy một chuyến đi. */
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

/**
 * Moves the trip's dates together with its shared itinerary. Planning implements it
 * (`changeTripDates`); `src/app` passes it in, because trips ranks below planning.
 */
export type ChangeTripDates = (
  userId: string,
  tripId: string,
  input: UpdateTripInput,
) => Promise<void>;

/** Sửa thông tin chuyến đi. */
export async function updateTrip(
  userId: string,
  tripId: string,
  input: UpdateTripInput,
  changeDates: ChangeTripDates,
) {
  if (input.startDate !== undefined || input.endDate !== undefined) {
    await changeDates(userId, tripId, input);
    return getTripForUser(userId, tripId);
  }
  return prisma.$transaction(async (transaction) => {
    await requireMembership(transaction, userId, tripId, true);
    const currentCurrency = await assertTripCurrencyChangeAllowed(
      transaction,
      tripId,
      input.currency,
    );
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
        // Plan 41 L1: a budget is an amount in the old currency, so a currency change clears it.
        ...(input.currency !== undefined && input.currency !== currentCurrency
          ? { budgetAmount: null }
          : {}),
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
/** Đổi ảnh bìa. */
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

/** Đổi chế độ cho phép sửa lịch trình. */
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

/** Xóa chuyến đi. */
export async function deleteTrip(userId: string, tripId: string): Promise<void> {
  let photoKeys: string[] = [];
  let publicPlanIds: string[] = [];
  await withTripDeletionCutover(
    tripId,
    async (transaction) => {
      await requireMembership(transaction, userId, tripId, true);
    },
    async (transaction) => {
      publicPlanIds = (
        await transaction.publicPlan.findMany({
          where: { sourceTripId: tripId },
          select: { id: true },
        })
      ).map((plan) => plan.id);
      await transaction.publicPlan.updateMany({
        where: { sourceTripId: tripId },
        data: { status: PublicPlanStatus.UNPUBLISHED, sourceTripId: null },
      });
      // Delete the relational itinerary projection first so Place's Restrict FK
      // remains a safety layer without preventing deletion of the whole Trip graph.
      await transaction.itinerary.deleteMany({ where: { tripId } });
      // Wave D: the photo rows go with the Trip (cascade); their files are deleted after the commit.
      photoKeys = (
        await transaction.tripPhoto.findMany({ where: { tripId }, select: { storageKey: true } })
      ).map((photo) => photo.storageKey);
      await transaction.trip.delete({ where: { id: tripId } });
    },
  );
  // Plan 36 G-D6: the plan's static page stops showing it at once.
  for (const publicPlanId of publicPlanIds) revalidatePublicPlanPage(publicPlanId);
  await deleteStoredFiles(photoKeys);
}
