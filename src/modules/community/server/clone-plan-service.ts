import "server-only";

import { randomUUID } from "node:crypto";

import {
  PlanMode,
  Prisma,
  PublicPlanStatus,
  TripRole,
  UserStatus,
} from "@/generated/prisma/client";
import {
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import type { CloneTripDto, PublicPlanSnapshotV1 } from "@/modules/community/domain/dto";
import {
  publicPlanSnapshotV1Schema,
  type ClonePublicPlanInput,
} from "@/modules/community/domain/validation";
import { parseCalendarDate, serializeCalendarDate } from "@/shared/calendar/calendar-date";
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

function publicPlanNotFound(): AppError {
  return new AppError({
    code: "PUBLIC_PLAN_NOT_FOUND",
    message: "Public plan was not found.",
    status: 404,
  });
}

function addCalendarDays(date: Date, dayCount: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + dayCount);
  return result;
}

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

function localTime(value: string | null): Date | null {
  return value ? new Date(`1970-01-01T${value}:00.000Z`) : null;
}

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
      const startDate = parseCalendarDate(input.startDate);
      const endDate = addCalendarDays(startDate, source.durationDays - 1);
      const placeIdByKey = new Map(snapshot.places.map((place) => [place.key, randomUUID()]));
      const plan: PlanDocumentSnapshot = {
        schemaVersion: 1,
        ...(snapshot.notes ? { notes: snapshot.notes } : {}),
        days: snapshot.days.map((day) => ({
          id: randomUUID(),
          dayIndex: day.dayIndex,
          date: serializeCalendarDate(addCalendarDays(startDate, day.dayIndex - 1)),
          notes: day.notes,
          items: day.items.map((item) => ({
            id: randomUUID(),
            placeId: placeIdByKey.get(item.placeKey)!,
            order: item.order,
            startTime: item.startTime,
            notes: item.notes,
          })),
        })),
      };
      const trip = await transaction.trip.create({
        data: {
          name: input.name ?? source.title,
          description: source.description,
          destination: source.destination,
          startDate,
          endDate,
          currency: input.currency,
          planMode: PlanMode.EDIT,
          // M9-F5 (C2): the clone keeps the published cover, not the source Trip's current one.
          coverKey: source.coverKey,
          createdBy: userId,
          sourcePublicPlanId: source.id,
          sourceAuthorId: source.authorId,
          sourceAuthorNameSnapshot: source.authorNameSnapshot,
        },
        select: { id: true },
      });
      await transaction.tripMember.create({
        data: { tripId: trip.id, userId, role: TripRole.OWNER },
      });
      if (snapshot.places.length) {
        await transaction.place.createMany({
          data: snapshot.places.map((place) => ({
            id: placeIdByKey.get(place.key)!,
            tripId: trip.id,
            name: place.name,
            address: place.address,
            latitude: place.latitude,
            longitude: place.longitude,
            category: place.category,
            addedBy: userId,
          })),
        });
      }
      for (const day of plan.days) {
        await transaction.itinerary.create({
          data: {
            id: day.id,
            tripId: trip.id,
            date: parseCalendarDate(day.date),
            dayIndex: day.dayIndex,
            notes: day.notes ?? null,
            items: {
              create: day.items.map((item) => ({
                id: item.id,
                placeId: item.placeId,
                order: item.order,
                startTime: localTime(item.startTime ?? null),
                notes: item.notes ?? null,
              })),
            },
          },
        });
      }
      await transaction.yjsDocument.create({
        data: { tripId: trip.id, docState: Buffer.from(encodePlanDocument(plan)) },
      });

      return {
        id: trip.id,
        name: input.name ?? source.title,
        destination: source.destination,
        startDate: serializeCalendarDate(startDate),
        endDate: serializeCalendarDate(endDate),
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
