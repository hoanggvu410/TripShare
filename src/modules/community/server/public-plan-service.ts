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
  PublicPlanSpendDto,
  PublicPlanSpendTier,
} from "@/modules/community/domain/dto";
import {
  projectPublicPlanSnapshot,
  referencedPlaceIds,
} from "@/modules/community/domain/projector";
import {
  perPersonPerDayMinor,
  spendTierFor,
  type PeopleFilter,
  type SpendFilter,
} from "@/modules/community/domain/spend";
import {
  publicPlanSnapshotV1Schema,
  type PublicPlanListQueryInput,
  type PublishPlanInput,
} from "@/modules/community/domain/validation";
import { currencyPrecision, minorUnitsToDecimalString } from "@/modules/expenses/domain/money";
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
  groupSize: true,
  showSpend: true,
  spendCurrency: true,
  spendTotalMinor: true,
  spendPerPersonDayMinor: true,
  spendTier: true,
  removedAt: true,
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
  groupSize: true,
  showSpend: true,
  spendCurrency: true,
  spendTotalMinor: true,
  spendPerPersonDayMinor: true,
  spendTier: true,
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

/** Tạo lỗi chuyến đi chưa được xuất bản. */
function publicationNotFound(): AppError {
  return new AppError({
    code: "PUBLICATION_NOT_FOUND",
    message: "This Trip has not been published.",
    status: 404,
  });
}

/** Tạo lỗi lịch trình không xuất bản được. */
function invalidPublicationSnapshot(): AppError {
  return new AppError({
    code: "INVALID_PUBLICATION_SNAPSHOT",
    message: "The current Plan cannot be published safely.",
    status: 409,
  });
}

/** Tạo lỗi plan đã bị quản trị viên gỡ nên không xuất bản lại được. */
function publicationRemoved(): AppError {
  return new AppError({
    code: "PUBLICATION_REMOVED",
    message: "This plan was removed by a moderator and cannot be published again.",
    status: 403,
  });
}

/**
 * L14c: refuse to publish a plan an admin removed. FOR UPDATE serializes with an admin removing it
 * at the same moment, so a publish never overwrites a removal (the CHECK constraint is the backstop).
 */
async function assertNotRemoved(transaction: Prisma.TransactionClient, tripId: string) {
  const rows = await transaction.$queryRaw<{ removedAt: Date | null }[]>`
    SELECT "removedAt" FROM "PublicPlan" WHERE "sourceTripId" = ${tripId} FOR UPDATE
  `;
  if (rows[0]?.removedAt) throw publicationRemoved();
}

/** Tạo lỗi không tìm thấy plan công khai. */
function publicPlanNotFound(): AppError {
  return new AppError({
    code: "PUBLIC_PLAN_NOT_FOUND",
    message: "Public plan was not found.",
    status: 404,
  });
}

/** Tên tác giả mặc định khi để trống. */
function normalizeAuthorName(name: string | null): string {
  return name?.trim() || "Traveler";
}

interface SpendColumns {
  showSpend: boolean;
  spendCurrency: string | null;
  spendTotalMinor: bigint | null;
  spendPerPersonDayMinor: bigint | null;
  spendTier: PublicPlanSpendTier | null;
}

const NO_SPEND = {
  spendCurrency: null,
  spendTotalMinor: null,
  spendPerPersonDayMinor: null,
  spendTier: null,
} as const;

/** Wave I: `null` when hidden, when the Trip had no Expense, or for plans published before it. */
/** Đổi cột chi phí thành dữ liệu trả về, ẩn nếu tác giả tắt. */
function toSpendDto(row: SpendColumns): PublicPlanSpendDto | null {
  if (
    !row.showSpend ||
    row.spendCurrency === null ||
    row.spendTotalMinor === null ||
    row.spendPerPersonDayMinor === null
  ) {
    return null;
  }
  // BigInt(): raw queries may hand int8 back as a string depending on the driver.
  return {
    tier: row.spendTier,
    currency: row.spendCurrency,
    total: minorUnitsToDecimalString(BigInt(row.spendTotalMinor), row.spendCurrency),
    perPersonPerDay: minorUnitsToDecimalString(
      BigInt(row.spendPerPersonDayMinor),
      row.spendCurrency,
    ),
  };
}

/**
 * Wave I (plan 38 §4.1): the four spend columns for a publish. Only Expenses count; a
 * SettlementPayment moves money between members and is not spend. Expenses exist only for
 * currencies the money helpers support, so a non-zero sum always has a precision.
 */
/** Tính tổng chi phí và mức chi lúc xuất bản. */
async function computeSpend(
  transaction: Prisma.TransactionClient,
  tripId: string,
  currency: string,
  groupSize: number,
  days: number,
): Promise<Omit<SpendColumns, "showSpend">> {
  const { _sum } = await transaction.expense.aggregate({
    where: { tripId },
    _sum: { amount: true },
  });
  const sum = _sum.amount;
  if (!sum || sum.isZero()) return NO_SPEND;
  const totalMinor = BigInt(
    sum.mul(new Prisma.Decimal(10).pow(currencyPrecision(currency))).toFixed(0),
  );
  const perDay = perPersonPerDayMinor(totalMinor, groupSize, days);
  if (perDay === null) return NO_SPEND;
  return {
    spendCurrency: currency,
    spendTotalMinor: totalMinor,
    spendPerPersonDayMinor: perDay,
    spendTier: spendTierFor(currency, perDay),
  };
}

/** Dữ liệu quản lý bản xuất bản cho chủ chuyến đi. */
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
    groupSize: publication.groupSize,
    showSpend: publication.showSpend,
    spend: toSpendDto(publication),
    removed: publication.removedAt !== null,
  };
}

/** Đổi dòng dữ liệu thành một thẻ trong danh sách Khám phá. */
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
    groupSize: publication.groupSize,
    spend: toSpendDto(publication),
  };
}

/** Đổi dòng dữ liệu thành chi tiết plan công khai. */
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
/** Lấy ảnh công khai của các plan. */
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

/** Lấy id các ảnh đang được công khai của chuyến đi. */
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

/** Khóa chuyến đi trong transaction. */
async function lockTrip(transaction: Prisma.TransactionClient, tripId: string): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE
  `;
  if (!rows.length) {
    throw new AppError({ code: "TRIP_NOT_FOUND", message: "Trip was not found.", status: 404 });
  }
}

/** Kiểm tra người dùng là chủ chuyến đi đang hoạt động. */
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

/** Đọc lịch trình chuẩn từ database để xuất bản. */
export async function authoritativeSnapshot(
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

/** Xuất bản chuyến đi thành plan công khai. */
export async function publishPlan(
  userId: string,
  tripId: string,
  input: PublishPlanInput,
  dependencies: PublicationServiceDependencies = {},
): Promise<PublishPlanResult> {
  await prisma.$transaction(async (transaction) => {
    await requireActiveOwner(transaction, userId, tripId);
    await assertNotRemoved(transaction, tripId);
  });
  await (dependencies.sync ?? syncItinerary)(tripId, userId);

  const result = await prisma.$transaction(
    async (transaction) => {
      const user = await requireActiveOwner(transaction, userId, tripId, { lockTrip: true });
      await assertNotRemoved(transaction, tripId);
      const snapshot = await authoritativeSnapshot(transaction, tripId);
      // M9-F5: the cover is copied like the snapshot; later Trip cover changes stay private
      // until the next publish. Read after lockTrip so a concurrent cover change serializes.
      const { coverKey, currency } = await transaction.trip.findUniqueOrThrow({
        where: { id: tripId },
        select: { coverKey: true, currency: true },
      });
      // Wave I (plan 38 §4.1): recomputed on every publish, after lockTrip like the cover.
      const groupSize = await transaction.tripMember.count({ where: { tripId } });
      const spend = input.showSpend
        ? await computeSpend(transaction, tripId, currency, groupSize, snapshot.days.length)
        : NO_SPEND;
      const audience = { groupSize, showSpend: input.showSpend, ...spend };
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
          ...audience,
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
          ...audience,
          publishedAt: now,
          updatedAt: now,
        },
        select: publicPlanSelect,
      });
      // Wave D (D-D6, D-D8): the Trip's photos become public in this order; plan 41 L21: only
      // the shareable ones, numbered without gaps.
      await transaction.$executeRaw`
        UPDATE "TripPhoto" AS ph
        SET "publishedPosition" = ranked."publicPosition"
        FROM (
          SELECT "id",
            CASE WHEN "shareable" THEN
              (COUNT(*) FILTER (WHERE "shareable") OVER (ORDER BY "position", "id"))::int - 1
            END AS "publicPosition"
          FROM "TripPhoto" WHERE "tripId" = ${tripId}
        ) AS ranked
        WHERE ph."id" = ranked."id"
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

/** Lấy trạng thái xuất bản của chuyến đi. */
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

/** Gỡ plan công khai. */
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

const PEOPLE_CONDITIONS: Record<PeopleFilter, Prisma.Sql> = {
  "1": Prisma.sql`p."groupSize" = 1`,
  "2": Prisma.sql`p."groupSize" = 2`,
  "3-5": Prisma.sql`p."groupSize" BETWEEN 3 AND 5`,
  "6+": Prisma.sql`p."groupSize" >= 6`,
};

const SPEND_TIERS: Record<SpendFilter, PublicPlanSpendTier> = {
  low: "LOW",
  medium: "MEDIUM",
  high: "HIGH",
};

/** Lấy danh sách plan công khai có lọc, sắp xếp, phân trang. */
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
  // Wave I: a NULL groupSize/spendTier never matches, so older or hidden plans drop out.
  if (input.people) conditions.push(PEOPLE_CONDITIONS[input.people]);
  if (input.spend) {
    conditions.push(Prisma.sql`p."spendTier" = ${SPEND_TIERS[input.spend]}::"PublicPlanSpendTier"`);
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
      p."viewCount",
      p."groupSize",
      p."showSpend",
      p."spendCurrency",
      p."spendTotalMinor",
      p."spendPerPersonDayMinor",
      p."spendTier"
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
/** Lấy gợi ý điểm đến phổ biến cho ô tìm kiếm. */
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

/** Plan 41 L28: các plan công khai cho sitemap.xml, mới sửa trước, tối đa 1000. */
export async function listSitemapPlans(): Promise<Array<{ id: string; updatedAt: Date }>> {
  return prisma.publicPlan.findMany({
    where: { status: PublicPlanStatus.PUBLISHED },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: 1_000,
    select: { id: true, updatedAt: true },
  });
}

/** Lấy chi tiết một plan công khai. */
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
