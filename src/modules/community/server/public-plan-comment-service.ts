import "server-only";

import { createHash } from "node:crypto";

import { Prisma, UserStatus } from "@/generated/prisma/client";
import {
  decodePublicCommentCursor,
  encodePublicCommentCursor,
} from "@/modules/community/domain/cursor";
import type { PublicCommentDto, PublicCommentListDto } from "@/modules/community/domain/dto";
import { publicCommentAuthorName } from "@/modules/community/domain/engagement";
import type {
  CreatePublicCommentInput,
  PublicCommentListQueryInput,
} from "@/modules/community/domain/validation";
import { notificationSnippet } from "@/modules/identity/domain/notification";
import { notify } from "@/modules/identity/server";
import { revalidatePublicPlanPage } from "@/shared/cache/public-plan-page";
import { prisma } from "@/shared/db";
import { AppError } from "@/shared/http/errors";

/** Tạo lỗi không tìm thấy plan công khai. */
function publicPlanNotFound(): AppError {
  return new AppError({
    code: "PUBLIC_PLAN_NOT_FOUND",
    message: "Public plan was not found.",
    status: 404,
  });
}

/** Tạo lỗi không tìm thấy bình luận. */
function commentNotFound(): AppError {
  return new AppError({
    code: "COMMENT_NOT_FOUND",
    message: "Comment was not found.",
    status: 404,
  });
}

/** One-way seed for the generated avatar; never the user id itself (plan 31 §4.12). */
/** Tạo mã ảnh đại diện cho người bình luận mà không lộ id. */
export function commentAvatarSeed(userId: string): string {
  return createHash("sha256").update(`comment-author:${userId}`).digest("hex").slice(0, 16);
}

interface CommentRow {
  id: string;
  content: string;
  createdAt: Date;
  authorId: string;
  authorName: string | null;
  authorStatus: UserStatus;
}

/** Đổi dòng bình luận thành dữ liệu trả về. */
function toDto(
  row: CommentRow,
  viewerUserId: string | null,
  planAuthorId: string,
): PublicCommentDto {
  const isMine = viewerUserId !== null && viewerUserId === row.authorId;
  const author = publicCommentAuthorName(row.authorStatus, row.authorName);
  return {
    id: row.id,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    author: { ...author, avatarSeed: commentAvatarSeed(row.authorId) },
    isMine,
    canDelete: isMine || (viewerUserId !== null && viewerUserId === planAuthorId),
  };
}

/** Locks the caller's `User` row for share and requires ACTIVE (lock order: User, then PublicPlan). */
/** Khóa và kiểm tra người dùng đang hoạt động. */
async function requireActiveUser(transaction: Prisma.TransactionClient, userId: string) {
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
  return user;
}

/** Khóa plan đã đăng trong transaction. */
async function lockPublishedPlan(transaction: Prisma.TransactionClient, publicPlanId: string) {
  const plans = await transaction.$queryRaw<Array<{ authorId: string; title: string }>>`
    SELECT "authorId", "title"
    FROM "PublicPlan"
    WHERE "id" = ${publicPlanId}
      AND "status" = 'PUBLISHED'::"PublicPlanStatus"
    FOR SHARE
  `;
  if (!plans[0]) throw publicPlanNotFound();
  return plans[0];
}

/** Public read, newest first. Hides deleted comments and comments of BANNED authors (B-D5). */
/** Lấy danh sách bình luận công khai, mới nhất trước. */
export async function listPublicPlanComments(
  publicPlanId: string,
  input: PublicCommentListQueryInput,
  viewerUserId: string | null = null,
): Promise<PublicCommentListDto> {
  const cursor = input.cursor ? decodePublicCommentCursor(input.cursor) : null;
  const plan = await prisma.publicPlan.findFirst({
    where: { id: publicPlanId, status: "PUBLISHED" },
    select: { authorId: true },
  });
  if (!plan) throw publicPlanNotFound();

  const conditions: Prisma.Sql[] = [
    Prisma.sql`c."publicPlanId" = ${publicPlanId}`,
    Prisma.sql`c."deletedAt" IS NULL`,
    Prisma.sql`u."status" <> 'BANNED'::"UserStatus"`,
  ];
  if (cursor) {
    conditions.push(Prisma.sql`
      (
        c."createdAt" < ${cursor.createdAt}
        OR (c."createdAt" = ${cursor.createdAt} AND c."id" < ${cursor.id})
      )
    `);
  }

  const rows = await prisma.$queryRaw<CommentRow[]>(Prisma.sql`
    SELECT
      c."id",
      c."content",
      c."createdAt",
      c."authorId",
      u."name" AS "authorName",
      u."status" AS "authorStatus"
    FROM "PublicPlanComment" AS c
    JOIN "User" AS u ON u."id" = c."authorId"
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY c."createdAt" DESC, c."id" DESC
    LIMIT ${input.limit + 1}
  `);

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => toDto(row, viewerUserId, plan.authorId)),
    nextCursor:
      hasMore && last
        ? encodePublicCommentCursor({ createdAt: last.createdAt, id: last.id })
        : null,
  };
}

/** Thêm bình luận vào plan công khai. */
export async function createPublicPlanComment(
  userId: string,
  publicPlanId: string,
  input: CreatePublicCommentInput,
): Promise<PublicCommentDto> {
  const comment = await prisma.$transaction(async (transaction) => {
    const user = await requireActiveUser(transaction, userId);
    const plan = await lockPublishedPlan(transaction, publicPlanId);
    const created = await transaction.publicPlanComment.create({
      data: { publicPlanId, authorId: userId, content: input.content },
      select: { id: true, content: true, createdAt: true },
    });
    // Plan 40 K3: the plan's author hears about comments from other people.
    await notify(transaction, [
      {
        userId: plan.authorId,
        type: "PUBLIC_PLAN_COMMENTED",
        actorId: userId,
        data: { publicPlanId, planTitle: notificationSnippet(plan.title) },
      },
    ]);
    return toDto(
      {
        ...created,
        authorId: userId,
        authorName: user.name,
        authorStatus: UserStatus.ACTIVE,
      },
      userId,
      plan.authorId,
    );
  });
  // Plan 36 G-D6 (V1 M1): the plan's static page shows the first comment page.
  revalidatePublicPlanPage(publicPlanId);
  return comment;
}

/**
 * Soft delete (plan 31 B-D10): sets `deletedAt`, never removes the row or edits `content`.
 * Allowed for the comment's author and for the plan's author; repeating it is a no-op.
 */
/** Xóa mềm bình luận. */
export async function deletePublicPlanComment(
  userId: string,
  publicPlanId: string,
  commentId: string,
): Promise<void> {
  const changed = await prisma.$transaction(async (transaction) => {
    await requireActiveUser(transaction, userId);
    const plan = await lockPublishedPlan(transaction, publicPlanId);

    const comments = await transaction.$queryRaw<
      Array<{ authorId: string; deletedAt: Date | null }>
    >`
      SELECT "authorId", "deletedAt"
      FROM "PublicPlanComment"
      WHERE "id" = ${commentId} AND "publicPlanId" = ${publicPlanId}
      FOR UPDATE
    `;
    const comment = comments[0];
    if (!comment) throw commentNotFound();
    if (comment.authorId !== userId && plan.authorId !== userId) {
      throw new AppError({
        code: "FORBIDDEN",
        message: "Only the comment author or the plan author can delete this comment.",
        status: 403,
      });
    }
    if (comment.deletedAt) return false;

    await transaction.$executeRaw`
      UPDATE "PublicPlanComment"
      SET "deletedAt" = now()
      WHERE "id" = ${commentId} AND "deletedAt" IS NULL
    `;
    return true;
  });
  // Plan 36 G-D6 (V1 M1): a deleted comment must leave the plan's static page at once.
  if (changed) revalidatePublicPlanPage(publicPlanId);
}
