import "server-only";

import { Prisma, PublicPlanStatus, UserStatus } from "@/generated/prisma/client";
import type { CloneTripDto, PublicPlanSnapshotV1 } from "@/modules/community/domain/dto";
import {
  publicPlanSnapshotV1Schema,
  type ClonePublicPlanInput,
} from "@/modules/community/domain/validation";
import { createTripFromSnapshot } from "@/modules/community/server/snapshot-trip";
import { serializeCalendarDate } from "@/shared/calendar/calendar-date";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

interface LockedPublicPlan {
  id: string;
  authorId: string;
  authorNameSnapshot: string;
  title: string;
  description: string | null;
  destination: string;
  durationDays: number;
  status: PublicPlanStatus;
  snapshot: Prisma.JsonValue;
  coverKey: string | null;
}

interface CandidatePublicPlan {
  authorId: string;
}

interface LockedUser {
  id: string;
  status: UserStatus;
}

/** Tạo lỗi không tìm thấy plan công khai. */
function publicPlanNotFound(): AppError {
  return new AppError({
    code: "PUBLIC_PLAN_NOT_FOUND",
    message: "Public plan was not found.",
    status: 404,
  });
}

/** Kiểm tra bản chụp plan hợp lệ và đúng số ngày. */
function validateSnapshot(
  value: Prisma.JsonValue,
  expectedDurationDays: number,
): PublicPlanSnapshotV1 {
  const parsed = publicPlanSnapshotV1Schema.safeParse(value);
  if (!parsed.success || parsed.data.days.length !== expectedDurationDays) {
    throw new Error("Stored PublicPlan snapshot is invalid.");
  }

  const placeKeys = new Set<string>();
  for (const place of parsed.data.places) {
    if (placeKeys.has(place.key)) throw new Error("Stored PublicPlan snapshot is invalid.");
    placeKeys.add(place.key);
  }
  for (const [dayPosition, day] of parsed.data.days.entries()) {
    if (day.dayIndex !== dayPosition + 1) {
      throw new Error("Stored PublicPlan snapshot is invalid.");
    }
    for (const [itemPosition, item] of day.items.entries()) {
      if (item.order !== itemPosition || !placeKeys.has(item.placeKey)) {
        throw new Error("Stored PublicPlan snapshot is invalid.");
      }
    }
  }
  return parsed.data;
}

/** Sao chép plan công khai thành chuyến đi mới của người dùng. */
export async function clonePublicPlan(
  userId: string,
  publicPlanId: string,
  input: ClonePublicPlanInput,
): Promise<CloneTripDto> {
  return prisma.$transaction(
    async (transaction) => {
      const candidates = await transaction.$queryRaw<CandidatePublicPlan[]>`
        SELECT "authorId"
        FROM "PublicPlan"
        WHERE "id" = ${publicPlanId}
      `;
      const candidate = candidates[0];
      const sourceAuthorId = candidate?.authorId ?? userId;
      const users = await transaction.$queryRaw<LockedUser[]>`
        SELECT "id", "status"
        FROM "User"
        WHERE "id" IN (${userId}, ${sourceAuthorId})
        ORDER BY "id" ASC
        FOR UPDATE
      `;
      const actor = users.find((user) => user.id === userId);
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
      if (!candidate || !users.some((user) => user.id === candidate.authorId)) {
        throw publicPlanNotFound();
      }

      const sources = await transaction.$queryRaw<LockedPublicPlan[]>`
        SELECT
          "id",
          "authorId",
          "authorNameSnapshot",
          "title",
          "description",
          "destination",
          "durationDays",
          "status",
          "snapshot",
          "coverKey"
        FROM "PublicPlan"
        WHERE "id" = ${publicPlanId}
          AND "authorId" = ${candidate.authorId}
        FOR UPDATE
      `;
      const source = sources[0];
      if (!source || source.status !== PublicPlanStatus.PUBLISHED) throw publicPlanNotFound();

      const snapshot = validateSnapshot(source.snapshot, source.durationDays);
      const trip = await createTripFromSnapshot(transaction, {
        userId,
        snapshot,
        startDate: input.startDate,
        name: input.name ?? source.title,
        description: source.description,
        destination: source.destination,
        currency: input.currency,
        // M9-F5 (C2): the clone keeps the published cover, not the source Trip's current one.
        coverKey: source.coverKey,
        attribution: {
          publicPlanId: source.id,
          authorId: source.authorId,
          authorNameSnapshot: source.authorNameSnapshot,
        },
      });

      return {
        id: trip.id,
        name: input.name ?? source.title,
        destination: source.destination,
        startDate: serializeCalendarDate(trip.startDate),
        endDate: serializeCalendarDate(trip.endDate),
        currency: input.currency,
        planMode: "EDIT",
        currentUserRole: "OWNER",
        attribution: {
          publicPlanId: source.id,
          authorName: source.authorNameSnapshot,
          publicLinkAvailable: true,
        },
      };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}
