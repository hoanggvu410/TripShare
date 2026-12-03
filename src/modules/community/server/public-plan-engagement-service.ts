import "server-only";

import { createHash } from "node:crypto";

import { Prisma, UserStatus } from "@/generated/prisma/client";
import { isBotUserAgent } from "@/modules/community/domain/engagement";
import type { PublicPlanEngagementDto, PublicPlanLikeDto } from "@/modules/community/domain/dto";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";
import { logUnexpectedError } from "@/shared/http/log";

/** Chance that a recorded view also prunes dedupe rows older than yesterday (plan 31 §4.8). */
export const VIEW_PRUNE_PROBABILITY = 0.01;

/** Tạo lỗi không tìm thấy plan công khai. */
function publicPlanNotFound(): AppError {
  return new AppError({
    code: "PUBLIC_PLAN_NOT_FOUND",
    message: "Public plan was not found.",
    status: 404,
  });
}

/** Locks the caller's `User` row for share and requires an ACTIVE account (lock order: User first). */
/** Khóa và kiểm tra người dùng đang hoạt động. */
async function requireActiveUser(transaction: Prisma.TransactionClient, userId: string) {
  const users = await transaction.$queryRaw<Array<{ status: UserStatus }>>`
    SELECT "status" FROM "User" WHERE "id" = ${userId} FOR SHARE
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
}

/**
 * Like or unlike a PUBLISHED plan. Idempotent: repeating the same call returns the same count.
 * `PublicPlan.likeCount` always equals the number of `PublicPlanLike` rows of the plan: the row
 * and the counter change in one transaction, with the plan row locked.
 */
/** Thích hoặc bỏ thích một plan và cập nhật số like. */
export async function setPublicPlanLike(
  userId: string,
  publicPlanId: string,
  liked: boolean,
): Promise<PublicPlanLikeDto> {
  return prisma.$transaction(async (transaction) => {
    await requireActiveUser(transaction, userId);

    const plans = await transaction.$queryRaw<Array<{ likeCount: number }>>`
      SELECT "likeCount"
      FROM "PublicPlan"
      WHERE "id" = ${publicPlanId}
        AND "status" = 'PUBLISHED'::"PublicPlanStatus"
      FOR UPDATE
    `;
    const plan = plans[0];
    if (!plan) throw publicPlanNotFound();

    const changed = liked
      ? await transaction.$queryRaw<Array<{ changed: number }>>`
          INSERT INTO "PublicPlanLike" ("publicPlanId", "userId")
          VALUES (${publicPlanId}, ${userId})
          ON CONFLICT DO NOTHING
          RETURNING 1 AS "changed"
        `
      : await transaction.$queryRaw<Array<{ changed: number }>>`
          DELETE FROM "PublicPlanLike"
          WHERE "publicPlanId" = ${publicPlanId} AND "userId" = ${userId}
          RETURNING 1 AS "changed"
        `;
    if (changed.length === 0) return { liked, likeCount: plan.likeCount };

    // Raw SQL on purpose: `prisma.publicPlan.update` would also bump `updatedAt`.
    const delta = liked ? 1 : -1;
    const updated = await transaction.$queryRaw<Array<{ likeCount: number }>>`
      UPDATE "PublicPlan"
      SET "likeCount" = "likeCount" + ${delta}::int
      WHERE "id" = ${publicPlanId}
      RETURNING "likeCount"
    `;
    return { liked, likeCount: updated[0].likeCount };
  });
}

/** First 32 hex chars of sha256 of the viewer identity (plan 31 B-D2). Raw IP/UA are never stored. */
/** Tạo khóa ẩn danh nhận diện người xem. */
export function publicPlanViewerKey(input: {
  viewerUserId: string | null;
  ip: string;
  userAgent: string | null;
}): string {
  const identity = input.viewerUserId
    ? `u:${input.viewerUserId}`
    : `g:${input.ip}|${input.userAgent ?? ""}`;
  return createHash("sha256").update(identity).digest("hex").slice(0, 32);
}

export interface RecordPublicPlanViewInput {
  publicPlanId: string;
  /** Signed-in ACTIVE viewer, else null (guest or disabled account). */
  viewerUserId: string | null;
  ip: string;
  userAgent: string | null;
  now?: Date;
}

/**
 * Counts one view per viewer, plan and UTC day. Bots, the plan's author and plans that are not
 * PUBLISHED are ignored. Returns whether the view was counted; callers never expose that.
 */
/** Đếm lượt xem, mỗi người một lần trong ngày. */
export async function recordPublicPlanView(
  input: RecordPublicPlanViewInput,
): Promise<{ counted: boolean }> {
  if (isBotUserAgent(input.userAgent)) return { counted: false };

  const viewerKey = publicPlanViewerKey(input);
  const day = (input.now ?? new Date()).toISOString().slice(0, 10);
  const authorExclusion = input.viewerUserId ?? "";

  const counted = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH plan AS (
      SELECT "id" FROM "PublicPlan"
      WHERE "id" = ${input.publicPlanId}
        AND "status" = 'PUBLISHED'::"PublicPlanStatus"
        AND "authorId" <> ${authorExclusion}
    ), inserted AS (
      INSERT INTO "PublicPlanView" ("publicPlanId", "viewerKey", "day")
      SELECT "id", ${viewerKey}, ${day}::date FROM plan
      ON CONFLICT DO NOTHING
      RETURNING "publicPlanId"
    )
    UPDATE "PublicPlan"
    SET "viewCount" = "viewCount" + 1
    WHERE "id" IN (SELECT "publicPlanId" FROM inserted)
    RETURNING "id"
  `;

  if (Math.random() < VIEW_PRUNE_PROBABILITY) {
    try {
      await prisma.$executeRaw`DELETE FROM "PublicPlanView" WHERE "day" < ${day}::date - 1`;
    } catch (error) {
      logUnexpectedError(error, { route: "public-plan-view-prune" });
    }
  }
  return { counted: counted.length > 0 };
}

/**
 * Engagement for a page of plans: the stored counters plus comment and clone counts computed in two
 * grouped queries (plan 31 B-D8). Plans without rows count 0.
 */
/** Lấy số like, bình luận, lượt xem của nhiều plan. */
export async function loadPublicPlanEngagement(
  rows: ReadonlyArray<{ id: string; likeCount: number; viewCount: number }>,
): Promise<Map<string, PublicPlanEngagementDto>> {
  const result = new Map<string, PublicPlanEngagementDto>();
  if (rows.length === 0) return result;
  const ids = Prisma.join(rows.map((row) => row.id));

  const [comments, clones] = await Promise.all([
    prisma.$queryRaw<Array<{ publicPlanId: string; count: number }>>`
      SELECT c."publicPlanId", count(*)::int AS "count"
      FROM "PublicPlanComment" AS c
      JOIN "User" AS u ON u."id" = c."authorId"
      WHERE c."publicPlanId" IN (${ids})
        AND c."deletedAt" IS NULL
        AND u."status" <> 'BANNED'::"UserStatus"
      GROUP BY c."publicPlanId"
    `,
    prisma.$queryRaw<Array<{ publicPlanId: string; count: number }>>`
      SELECT t."sourcePublicPlanId" AS "publicPlanId", count(*)::int AS "count"
      FROM "Trip" AS t
      WHERE t."sourcePublicPlanId" IN (${ids})
      GROUP BY t."sourcePublicPlanId"
    `,
  ]);
  const commentCounts = new Map(comments.map((row) => [row.publicPlanId, row.count]));
  const cloneCounts = new Map(clones.map((row) => [row.publicPlanId, row.count]));

  for (const row of rows) {
    result.set(row.id, {
      likeCount: row.likeCount,
      viewCount: row.viewCount,
      commentCount: commentCounts.get(row.id) ?? 0,
      cloneCount: cloneCounts.get(row.id) ?? 0,
    });
  }
  return result;
}
