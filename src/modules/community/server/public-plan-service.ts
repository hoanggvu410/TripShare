import "server-only";

import { Prisma, PublicPlanStatus, TripRole, UserStatus } from "@/generated/prisma/client";
import { decodePlanSnapshot } from "@/modules/collaboration/domain/yjs-document";
import {
  decodePublicPlanCursor,
  decodePublicPlanLikesCursor,
  encodePublicPlanCursor,
  encodePublicPlanLikesCursor,
} from "@/modules/community/domain/cursor";
import {
  DESTINATION_SUGGESTION_COUNT,
  mergeDestinationSuggestions,
} from "@/modules/community/domain/destinations";
import type {
  PublicPlanDetailDto,
  PublicPlanEngagementDto,
  PublicPlanListDto,
  PublicPlanListItemDto,
  PublicPlanManagementDto,
  PublicPlanSnapshotV1,
} from "@/modules/community/domain/dto";
import {
  projectPublicPlanSnapshot,
  referencedPlaceIds,
} from "@/modules/community/domain/projector";
import {
  publicPlanSnapshotV1Schema,
  type PublicPlanListQueryInput,
  type PublishPlanInput,
} from "@/modules/community/domain/validation";
import type { PhotoViewDto } from "@/modules/trips/domain/photos";
import { revalidatePublicPlanPage } from "@/shared/cache/public-plan-page";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { syncItinerary } from "@/modules/planning/server";
import { loadPublicPlanEngagement } from "@/modules/community/server/public-plan-engagement-service";

const publicPlanSelect = {
  id: true,
  title: true,
  description: true,
  destination: true,
  durationDays: true,
  authorNameSnapshot: true,
  status: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  snapshot: true,
  coverKey: true,
} satisfies Prisma.PublicPlanSelect;

type PublicPlanRow = Prisma.PublicPlanGetPayload<{ select: typeof publicPlanSelect }>;

const publicReadSelect = {
  id: true,
  title: true,
  description: true,
  destination: true,
  durationDays: true,
  authorNameSnapshot: true,
  publishedAt: true,
  coverKey: true,
  likeCount: true,
  viewCount: true,
} satisfies Prisma.PublicPlanSelect;

type PublicReadRow = Prisma.PublicPlanGetPayload<{ select: typeof publicReadSelect }>;
type PublicDetailRow = PublicReadRow & { snapshot: Prisma.JsonValue };

export interface PublicationServiceDependencies {
  now?: () => Date;
  sync?: typeof syncItinerary;
}

export interface PublishPlanResult {
  publication: PublicPlanManagementDto;
  created: boolean;
}

function publicationNotFound(): AppError {
  return new AppError({
    code: "PUBLICATION_NOT_FOUND",
    message: "This Trip has not been published.",
    status: 404,
  });
}

function invalidPublicationSnapshot(): AppError {
  return new AppError({
    code: "INVALID_PUBLICATION_SNAPSHOT",
    message: "The current Plan cannot be published safely.",
    status: 409,
  });
}

function publicPlanNotFound(): AppError {
  return new AppError({
    code: "PUBLIC_PLAN_NOT_FOUND",
    message: "Public plan was not found.",
    status: 404,
  });
}

function normalizeAuthorName(name: string | null): string {
  return name?.trim() || "Traveler";
}

function toManagementDto(
  publication: PublicPlanRow,
  publishedPhotoIds: string[],
): PublicPlanManagementDto {
  const snapshot = publicPlanSnapshotV1Schema.safeParse(publication.snapshot);
  if (!snapshot.success) throw new Error("Stored PublicPlan snapshot is invalid.");
  return {
    id: publication.id,
    title: publication.title,
    description: publication.description,
    destination: publication.destination,
    durationDays: publication.durationDays,
    author: { name: publication.authorNameSnapshot },
    status: publication.status,
    publishedAt: publication.publishedAt.toISOString(),
    createdAt: publication.createdAt.toISOString(),
    updatedAt: publication.updatedAt.toISOString(),
    snapshot: snapshot.data,
    coverKey: publication.coverKey,
    publishedPhotoIds,
  };
}

function toPublicListItem(
  publication: PublicReadRow,
  engagement: PublicPlanEngagementDto,
  coverPhoto: PhotoViewDto | null,
): PublicPlanListItemDto {
  return {
    id: publication.id,
    title: publication.title,
    description: publication.description,
    destination: publication.destination,
    durationDays: publication.durationDays,
    author: { name: publication.authorNameSnapshot },
    publishedAt: publication.publishedAt.toISOString(),
    coverKey: publication.coverKey,
    coverPhoto,
    engagement,
  };
}

function toPublicDetail(
  publication: PublicDetailRow,
  engagement: PublicPlanEngagementDto,
  likedByMe: boolean | null,
  photos: PhotoViewDto[],
): PublicPlanDetailDto {
  const snapshot = publicPlanSnapshotV1Schema.safeParse(publication.snapshot);
  if (!snapshot.success) throw new Error("Stored PublicPlan snapshot is invalid.");
  return {
    ...toPublicListItem(publication, engagement, photos[0] ?? null),
    snapshot: snapshot.data,
    photos,
    likedByMe,
  };
}

interface PublicPhotoRow extends PhotoViewDto {
  publicPlanId: string;
}

/**
 * Public photos of PUBLISHED plans in one query (no N+1): the Trip's photos that were copied at
 * the last publish (`publishedPosition` set), in public order. `coverOnly` keeps just the first,
 * which is all an Explore card needs. A plan whose Trip is gone has no `sourceTripId`, so no photos.
 */
async function loadPublicPhotos(
  publicPlanIds: string[],
  { coverOnly }: { coverOnly: boolean },
): Promise<Map<string, PhotoViewDto[]>> {
  const photos = new Map<string, PhotoViewDto[]>();
  if (publicPlanIds.length === 0) return photos;
  const rows = await prisma.$queryRaw<PublicPhotoRow[]>(Prisma.sql`
    SELECT p."id" AS "publicPlanId", ph."url", ph."width", ph."height", ph."caption"
    FROM "PublicPlan" AS p
    JOIN "TripPhoto" AS ph ON ph."tripId" = p."sourceTripId"
    WHERE p."id" IN (${Prisma.join(publicPlanIds)})
      AND p."status" = 'PUBLISHED'::"PublicPlanStatus"
      AND ph."publishedPosition" IS NOT NULL
      ${coverOnly ? Prisma.sql`AND ph."publishedPosition" = 0` : Prisma.empty}
    ORDER BY p."id", ph."publishedPosition"
  `);
  for (const { publicPlanId, ...photo } of rows) {
    photos.set(publicPlanId, [...(photos.get(publicPlanId) ?? []), photo]);
  }
  return photos;
}

async function publishedPhotoIds(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<string[]> {
  const rows = await transaction.tripPhoto.findMany({
    where: { tripId, publishedPosition: { not: null } },
    orderBy: { publishedPosition: "asc" },
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

async function lockTrip(transaction: Prisma.TransactionClient, tripId: string): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  if (!rows.length) {
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  }
}

async function requireActiveOwner(
  transaction: Prisma.TransactionClient,
  userId: string,
  tripId: string,
  options: { lockTrip?: boolean } = {},
) {
  const users = await transaction.$queryRaw<Array<{ name: string | null; status: UserStatus }>>`
    SELECT "name", "status" FROM "User" WHERE "id" = ${userId} FOR SHARE
  `;
  const user = users[0];
  if (!user) {
    throw new AppError({
      code: "AUTH_REQUIRED",
      message: "Authentication is required.",
      status: 401,
    });
  }
  if (user.status !== UserStatus.ACTIVE) {
    throw new AppError({
      code: "ACCOUNT_DISABLED",
      message: "This account is not active.",
      status: 403,
    });
  }
  if (options.lockTrip) await lockTrip(transaction, tripId);
  const membership = await transaction.tripMember.findUnique({
    where: { tripId_userId: { tripId, userId } },
    select: { role: true },
  });
  if (!membership) {
    if (!options.lockTrip && !(await transaction.trip.count({ where: { id: tripId } }))) {
      throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
    }
    throw new AppError({
      code: "FORBIDDEN",
      message: "Trip owner access is required.",
      status: 403,
    });
  }
  if (membership.role !== TripRole.OWNER) {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Trip owner access is required.",
      status: 403,
    });
  }
  return user;
}

async function authoritativeSnapshot(
  transaction: Prisma.TransactionClient,
  tripId: string,
): Promise<PublicPlanSnapshotV1> {
  const stored = await transaction.yjsDocument.findUnique({
    where: { tripId },
    select: { docState: true },
  });
  if (!stored) throw invalidPublicationSnapshot();

  let plan;
  try {
    plan = decodePlanSnapshot(new Uint8Array(stored.docState));
  } catch {
    throw invalidPublicationSnapshot();
  }
  const ids = referencedPlaceIds(plan);
  const places = await transaction.place.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      tripId: true,
      name: true,
      address: true,
      latitude: true,
      longitude: true,
      category: true,
      archivedAt: true,
    },
  });
  return projectPublicPlanSnapshot(tripId, plan, places);
}

export async function publishPlan(
  userId: string,
  tripId: string,
  input: PublishPlanInput,
  dependencies: PublicationServiceDependencies = {},
): Promise<PublishPlanResult> {
  await prisma.$transaction((transaction) => requireActiveOwner(transaction, userId, tripId));
  await (dependencies.sync ?? syncItinerary)(tripId, userId);

  const result = await prisma.$transaction(
    async (transaction) => {
      const user = await requireActiveOwner(transaction, userId, tripId, { lockTrip: true });
      const snapshot = await authoritativeSnapshot(transaction, tripId);
      // M9-F5: the cover is copied like the snapshot; later Trip cover changes stay private
      // until the next publish. Read after lockTrip so a concurrent cover change serializes.
      const { coverKey } = await transaction.trip.findUniqueOrThrow({
        where: { id: tripId },
        select: { coverKey: true },
      });
      const existing = await transaction.publicPlan.findUnique({
        where: { sourceTripId: tripId },
        select: { id: true },
      });
      const now = dependencies.now?.() ?? new Date();
      const publication = await transaction.publicPlan.upsert({
        where: { sourceTripId: tripId },
        create: {
          sourceTripId: tripId,
          authorId: userId,
          authorNameSnapshot: normalizeAuthorName(user.name),
          title: input.title,
          description: input.description,
          destination: input.destination,
          durationDays: snapshot.days.length,
          status: PublicPlanStatus.PUBLISHED,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          coverKey,
          publishedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        update: {
          authorId: userId,
          authorNameSnapshot: normalizeAuthorName(user.name),
          title: input.title,
          description: input.description,
          destination: input.destination,
          durationDays: snapshot.days.length,
          status: PublicPlanStatus.PUBLISHED,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          coverKey,
          publishedAt: now,
          updatedAt: now,
        },
        select: publicPlanSelect,
      });
      // Wave D (D-D6, D-D8): every photo the Trip has right now becomes public, in this order.
      await transaction.$executeRaw`
        UPDATE "TripPhoto" SET "publishedPosition" = "position" WHERE "tripId" = ${tripId}
      `;
      return {
        publication: toManagementDto(publication, await publishedPhotoIds(transaction, tripId)),
        created: existing === null,
      };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  // Plan 36 G-D6: the static page shows the new snapshot and photos at once.
  revalidatePublicPlanPage(result.publication.id);
  return result;
}

export async function getTripPublication(
  userId: string,
  tripId: string,
): Promise<PublicPlanManagementDto> {
  return prisma.$transaction(async (transaction) => {
    await requireActiveOwner(transaction, userId, tripId);
    const publication = await transaction.publicPlan.findUnique({
      where: { sourceTripId: tripId },
      select: publicPlanSelect,
    });
    if (!publication) throw publicationNotFound();
    return toManagementDto(publication, await publishedPhotoIds(transaction, tripId));
  });
}

export async function unpublishPlan(userId: string, tripId: string): Promise<void> {
  const publicPlanId = await prisma.$transaction(async (transaction) => {
    await requireActiveOwner(transaction, userId, tripId, { lockTrip: true });
    const publication = await transaction.publicPlan.findUnique({
      where: { sourceTripId: tripId },
      select: { id: true, status: true },
    });
    if (!publication) throw publicationNotFound();
    if (publication.status === PublicPlanStatus.PUBLISHED) {
      await transaction.publicPlan.update({
        where: { id: publication.id },
        data: { status: PublicPlanStatus.UNPUBLISHED },
      });
    }
    return publication.id;
  });
  // Plan 36 G-D6: the static page must stop showing the plan at once.
  revalidatePublicPlanPage(publicPlanId);
}

export async function listPublicPlans(input: PublicPlanListQueryInput): Promise<PublicPlanListDto> {
  // Plan 31 B-D7: each sort has its own cursor kind; the wrong kind is INVALID_CURSOR.
  const byLikes = input.sort === "likes";
  const cursor = input.cursor && !byLikes ? decodePublicPlanCursor(input.cursor) : null;
  const likesCursor = input.cursor && byLikes ? decodePublicPlanLikesCursor(input.cursor) : null;
  const conditions: Prisma.Sql[] = [Prisma.sql`p."status" = 'PUBLISHED'::"PublicPlanStatus"`];

  if (input.q) {
    conditions.push(Prisma.sql`
      to_tsvector(
        'simple',
        p."title" || ' ' || p."destination" || ' ' || coalesce(p."description", '')
      ) @@ plainto_tsquery('simple', ${input.q})
    `);
  }
  if (input.destination) {
    conditions.push(Prisma.sql`lower(p."destination") = lower(${input.destination})`);
  }
  if (input.durationDays) {
    conditions.push(Prisma.sql`p."durationDays" = ${input.durationDays}`);
  }
  if (cursor) {
    conditions.push(Prisma.sql`
      (
        p."publishedAt" < ${cursor.publishedAt}
        OR (p."publishedAt" = ${cursor.publishedAt} AND p."id" < ${cursor.id})
      )
    `);
  }
  if (likesCursor) {
    conditions.push(Prisma.sql`
      (
        p."likeCount" < ${likesCursor.likeCount}
        OR (p."likeCount" = ${likesCursor.likeCount} AND p."id" < ${likesCursor.id})
      )
    `);
  }
  const orderBy = byLikes
    ? Prisma.sql`p."likeCount" DESC, p."id" DESC`
    : Prisma.sql`p."publishedAt" DESC, p."id" DESC`;

  const rows = await prisma.$queryRaw<PublicReadRow[]>(Prisma.sql`
    SELECT
      p."id",
      p."title",
      p."description",
      p."destination",
      p."durationDays",
      p."authorNameSnapshot",
      p."publishedAt",
      p."coverKey",
      p."likeCount",
      p."viewCount"
    FROM "PublicPlan" AS p
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY ${orderBy}
    LIMIT ${input.limit + 1}
  `);

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const [engagement, coverPhotos] = await Promise.all([
    loadPublicPlanEngagement(page),
    loadPublicPhotos(
      page.map((row) => row.id),
      { coverOnly: true },
    ),
  ]);
  return {
    items: page.map((row) =>
      toPublicListItem(row, engagement.get(row.id)!, coverPhotos.get(row.id)?.[0] ?? null),
    ),
    nextCursor:
      hasMore && last
        ? byLikes
          ? encodePublicPlanLikesCursor({ likeCount: last.likeCount, id: last.id })
          : encodePublicPlanCursor({ publishedAt: last.publishedAt, id: last.id })
        : null,
  };
}

/**
 * Explore search suggestions (M9-F7 S1): the most-published destinations among PUBLISHED plans,
 * grouped case-insensitively (most recent spelling wins), topped up with a fixed list.
 */
export async function listDestinationSuggestions(): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ destination: string }>>(Prisma.sql`
    SELECT (array_agg(p."destination" ORDER BY p."publishedAt" DESC))[1] AS "destination"
    FROM "PublicPlan" AS p
    WHERE p."status" = 'PUBLISHED'::"PublicPlanStatus"
    GROUP BY lower(p."destination")
    ORDER BY count(*) DESC, max(p."publishedAt") DESC
    LIMIT ${DESTINATION_SUGGESTION_COUNT}
  `);
  return mergeDestinationSuggestions(rows.map((row) => row.destination));
}

export async function getPublicPlan(
  publicPlanId: string,
  viewerUserId: string | null = null,
): Promise<PublicPlanDetailDto> {
  const publication = await prisma.publicPlan.findFirst({
    where: { id: publicPlanId, status: PublicPlanStatus.PUBLISHED },
    select: { ...publicReadSelect, snapshot: true },
  });
  if (!publication) throw publicPlanNotFound();
  const [engagement, like, photos] = await Promise.all([
    loadPublicPlanEngagement([publication]),
    viewerUserId
      ? prisma.publicPlanLike.findUnique({
          where: { publicPlanId_userId: { publicPlanId, userId: viewerUserId } },
          select: { userId: true },
        })
      : null,
    loadPublicPhotos([publication.id], { coverOnly: false }),
  ]);
  return toPublicDetail(
    publication,
    engagement.get(publication.id)!,
    viewerUserId ? like !== null : null,
    photos.get(publication.id) ?? [],
  );
}
