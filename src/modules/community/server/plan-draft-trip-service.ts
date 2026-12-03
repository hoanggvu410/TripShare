import "server-only";

import { TripRole, UserStatus } from "@/generated/prisma/client";
import type { CreateTripFromDraftInput } from "@/modules/community/domain/plan-draft";
import { createTripFromSnapshot } from "@/modules/community/server/snapshot-trip";
import type { createTrip } from "@/modules/trips/server";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

/** Same body as `POST /api/v1/trips`, so a draft Trip is handled like any new Trip. */
export type DraftTripDto = Awaited<ReturnType<typeof createTrip>>;

interface LockedUser {
  id: string;
  status: UserStatus;
}

/**
 * AI-01 (plan 29 §6.2): creates a Trip from a draft snapshot that the client sends back. The
 * request schema has already re-validated the snapshot; nothing links the Trip to the draft.
 */
/** Tạo chuyến đi thật từ bản nháp đã duyệt. */
export async function createTripFromDraft(
  userId: string,
  input: CreateTripFromDraftInput,
): Promise<DraftTripDto> {
  return prisma.$transaction(
    async (transaction) => {
      // Same actor lock as clone: account disable/delete cannot interleave with the write.
      const users = await transaction.$queryRaw<LockedUser[]>`
        SELECT "id", "status"
        FROM "User"
        WHERE "id" = ${userId}
        FOR UPDATE
      `;
      const actor = users[0];
      if (!actor) {
        throw new AppError({
          code: "AUTH_REQUIRED",
          message: "Authentication is required.",
          status: 401,
        });
      }
      if (actor.status !== UserStatus.ACTIVE) {
        throw new AppError({
          code: "ACCOUNT_DISABLED",
          message: "This account is not active.",
          status: 403,
        });
      }

      const created = await createTripFromSnapshot(transaction, {
        userId,
        snapshot: input.snapshot,
        startDate: input.startDate,
        name: input.name ?? input.title,
        description: null,
        destination: input.destination,
        currency: input.currency,
        // No uploaded cover: the Trip shows the default marble for its destination.
        coverKey: null,
        attribution: null,
      });
      const trip = await transaction.trip.findUniqueOrThrow({
        where: { id: created.id },
        select: {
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
        },
      });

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
        coverPhoto: null, // a Trip made from a draft has no photos yet
        createdBy: trip.createdBy,
        createdAt: trip.createdAt.toISOString(),
        updatedAt: trip.updatedAt.toISOString(),
        currentUserRole: TripRole.OWNER,
        attribution: null,
      };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}
